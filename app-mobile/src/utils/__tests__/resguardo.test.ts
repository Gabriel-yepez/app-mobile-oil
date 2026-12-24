const nativo = {
  tiempoEncendido: jest.fn(),
  ocultar: jest.fn(),
  destapar: jest.fn(),
  dialogoDelSistema: jest.fn(),
};
let mockModulo: typeof nativo | null;

jest.mock('expo', () => ({ requireOptionalNativeModule: () => mockModulo }));

const cargar = (modulo: typeof nativo | null) => {
  mockModulo = modulo;
  let r!: typeof import('../resguardo');
  jest.isolateModules(() => {
    r = require('../resguardo');
  });
  return r;
};

beforeEach(() => {
  jest.resetAllMocks();
  nativo.ocultar.mockResolvedValue(undefined);
  nativo.destapar.mockResolvedValue(undefined);
  nativo.dialogoDelSistema.mockResolvedValue(undefined);
});

it('sin el módulo nativo no hay reloj y nada lanza', async () => {
  const r = cargar(null);
  expect(r.tiempoEncendido()).toBeNull();
  await r.ocultarVistaPrevia('#fff');
  await r.destapar();
  await expect(r.conDialogoDelSistema(async () => 'listo')).resolves.toBe('listo');
});

it('un reloj que falla cuenta como que no hay', () => {
  nativo.tiempoEncendido.mockImplementation(() => {
    throw new Error('x');
  });
  expect(cargar(nativo).tiempoEncendido()).toBeNull();
});

it('null deja de ocultar la vista previa', async () => {
  await cargar(nativo).ocultarVistaPrevia(null);
  expect(nativo.ocultar).toHaveBeenCalledWith(null);
});

it('avisa que cerró el diálogo aunque la tarea falle', async () => {
  const r = cargar(nativo);
  await expect(
    r.conDialogoDelSistema(() => Promise.reject(new Error('x'))),
  ).rejects.toThrow('x');
  expect(nativo.dialogoDelSistema.mock.calls).toEqual([[true], [false]]);
});
