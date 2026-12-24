import AsyncStorage from 'expo-sqlite/kv-store';
import { hayBiometria, pedirBiometria } from '../../utils/biometria';
import { tiempoEncendido } from '../../utils/resguardo';
import { GRACIA_MS, useBloqueo } from '../bloqueo';

jest.mock('../../utils/biometria');
jest.mock('../../utils/resguardo');

const hay = hayBiometria as jest.MockedFunction<typeof hayBiometria>;
const pedir = pedirBiometria as jest.MockedFunction<typeof pedirBiometria>;
const reloj = tiempoEncendido as jest.MockedFunction<typeof tiempoEncendido>;
const store = () => useBloqueo.getState();

beforeEach(() => {
  jest.clearAllMocks();
  hay.mockResolvedValue(true);
  pedir.mockResolvedValue('ok');
  reloj.mockReturnValue(1_000_000);
  useBloqueo.setState({
    activado: false,
    bloqueada: false,
    listo: false,
    fuera: false,
    salioEn: null,
  });
});

describe('arranque', () => {
  // Sin mirar la sesión: abrir sin conexión no puede ser la forma de entrar.
  it.each([true, false])('activado=%s decide si arranca bloqueada', (activado) => {
    useBloqueo.setState({ activado });
    store().iniciar();
    expect(store()).toMatchObject({ listo: true, bloqueada: activado });
  });

  it('solo se decide una vez', () => {
    store().iniciar();
    useBloqueo.setState({ activado: true });
    store().iniciar();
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
  const ausentarse = (ms: number | null) => {
    store().alSalir();
    reloj.mockReturnValue(ms === null ? null : 1_000_000 + ms);
    store().alVolver();
  };

  it.each([
    ['justo en el límite', GRACIA_MS, false],
    ['pasado el límite', GRACIA_MS + 1, true],
    ['sin reloj con qué medir', null, true],
  ])('%s', (_, ms, bloqueada) => {
    useBloqueo.setState({ activado: true });
    ausentarse(ms);
    expect(store().bloqueada).toBe(bloqueada);
  });

  it('si no se pudo leer el reloj al salir, bloquea', () => {
    useBloqueo.setState({ activado: true });
    reloj.mockReturnValueOnce(null);
    ausentarse(10);
    expect(store().bloqueada).toBe(true);
  });

  it('cambiar la hora del teléfono no evita el bloqueo', () => {
    const hora = jest.spyOn(Date, 'now').mockReturnValue(5_000);
    useBloqueo.setState({ activado: true });
    ausentarse(GRACIA_MS + 1);
    expect(store().bloqueada).toBe(true);
    hora.mockRestore();
  });

  it('volver pronto no levanta un bloqueo que ya estaba', () => {
    useBloqueo.setState({ activado: true, bloqueada: true });
    ausentarse(10);
    expect(store().bloqueada).toBe(true);
  });

  it('desactivado nunca bloquea', () => {
    ausentarse(GRACIA_MS * 10);
    expect(store().bloqueada).toBe(false);
  });

  // iOS pasa por "inactive" con el propio Face ID: eso no es haber salido.
  it('volver sin haber salido no bloquea', () => {
    useBloqueo.setState({ activado: true });
    store().alVolver();
    expect(store().bloqueada).toBe(false);
  });
});

it('olvidar apaga la preferencia pero deja la pantalla puesta', () => {
  useBloqueo.setState({ activado: true, bloqueada: true });
  store().olvidar();
  expect(store()).toMatchObject({ activado: false, bloqueada: true });
});
