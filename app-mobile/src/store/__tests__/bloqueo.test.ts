import AsyncStorage from 'expo-sqlite/kv-store';
import { hayBiometria, pedirBiometria } from '../../utils/biometria';
import { GRACIA_MS, useBloqueo } from '../bloqueo';

jest.mock('../../utils/biometria');

const hay = hayBiometria as jest.MockedFunction<typeof hayBiometria>;
const pedir = pedirBiometria as jest.MockedFunction<typeof pedirBiometria>;
const store = () => useBloqueo.getState();

beforeEach(() => {
  jest.clearAllMocks();
  hay.mockResolvedValue(true);
  pedir.mockResolvedValue('ok');
  useBloqueo.setState({ activado: false, bloqueada: false, listo: false, salioEn: null });
});

describe('arranque', () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
  ])('activado=%s, sesión=%s → bloqueada=%s', (activado, sesion, esperado) => {
    useBloqueo.setState({ activado });
    store().iniciar(sesion);
    expect(store()).toMatchObject({ listo: true, bloqueada: esperado });
  });

  // Entrar con contraseña cambia la sesión a mitad de camino: no puede volver a
  // evaluarse como un arranque y pedir la biometría a quien acaba de entrar.
  it('solo se decide una vez', () => {
    useBloqueo.setState({ activado: true });
    store().iniciar(false);
    store().iniciar(true);
    expect(store().bloqueada).toBe(false);
  });
});

describe('activar y desactivar', () => {
  it('sin biometría en el teléfono no pide nada ni activa', async () => {
    hay.mockResolvedValue(false);
    expect(await store().activar()).toBe('sin-configurar');
    expect(pedir).not.toHaveBeenCalled();
    expect(store().activado).toBe(false);
  });

  it('activa al confirmar y guarda solo la preferencia', async () => {
    useBloqueo.setState({ bloqueada: true });
    expect(await store().activar()).toBe('ok');
    expect(store().activado).toBe(true);
    const guardado = JSON.parse((await AsyncStorage.getItem('ruedalo:bloqueo'))!);
    expect(guardado.state).toEqual({ activado: true });
  });

  it('si no se confirma, todo queda como estaba', async () => {
    pedir.mockResolvedValue('no');
    await store().activar();
    expect(store().activado).toBe(false);

    useBloqueo.setState({ activado: true });
    await store().desactivar();
    expect(store().activado).toBe(true);
  });
});

describe('desbloquear', () => {
  it.each([
    ['ok', false],
    ['no', true],
    ['sin-configurar', true],
  ] as const)('con "%s" bloqueada=%s', async (resultado, bloqueada) => {
    pedir.mockResolvedValue(resultado);
    useBloqueo.setState({ activado: true, bloqueada: true });
    await store().desbloquear();
    expect(store().bloqueada).toBe(bloqueada);
  });
});

describe('volver del segundo plano', () => {
  it.each([
    ['justo en el límite', GRACIA_MS, false],
    ['pasado el límite', GRACIA_MS + 1, true],
    ['con el reloj atrasado', -1, true],
  ])('%s', (_, fuera, bloqueada) => {
    useBloqueo.setState({ activado: true });
    store().alSalir(1_000_000);
    store().alVolver(1_000_000 + fuera);
    expect(store().bloqueada).toBe(bloqueada);
  });

  it('volver pronto no levanta un bloqueo que ya estaba', () => {
    useBloqueo.setState({ activado: true, bloqueada: true });
    store().alSalir(0);
    store().alVolver(10);
    expect(store().bloqueada).toBe(true);
  });

  it('desactivado nunca bloquea', () => {
    store().alSalir(0);
    store().alVolver(GRACIA_MS * 10);
    expect(store().bloqueada).toBe(false);
  });

  // iOS pasa por "inactive" con el propio Face ID: eso no es haber salido.
  it('volver sin haber salido no bloquea', () => {
    useBloqueo.setState({ activado: true });
    store().alVolver(GRACIA_MS * 10);
    expect(store().bloqueada).toBe(false);
  });
});

it('olvidar apaga la preferencia pero deja la pantalla puesta', () => {
  useBloqueo.setState({ activado: true, bloqueada: true });
  store().olvidar();
  expect(store()).toMatchObject({ activado: false, bloqueada: true });
});
