import { limpiarDatosDeCuenta, prepararCuenta } from '../limpiarCuenta';
import { useVehicles } from '../useVehicles';
import { useBloqueo } from '../bloqueo';
import { useBrands } from '../useBrands';
import { useShops } from '../useShops';
import { useSuscripcion } from '../suscripcion';
import {
  guardarCola,
  guardarDueno,
  guardarFlota,
  leerCola,
  leerDueno,
  leerFlota,
} from '../../data/local/store';
import type { ApiVehicle } from '../../api/controllers/vehicles.controller';
import type { QueueEntry } from '../../data/sync/queue';

jest.mock('../../utils/biometria');
jest.mock('../../api/controllers/vehicles.controller');
jest.mock('../../api/controllers/brands.controller');
jest.mock('../../api/controllers/shops.controller');
jest.mock('../../api/controllers/subscriptions.controller');

const vehiculo = { id: 'v1', brand: 'Toyota' } as ApiVehicle;
const entrada: QueueEntry = {
  op: { op: 'DELETE_VEHICLE', id: 'v1' },
  intentos: 0,
  encoladaEn: '2026-06-04T00:00:00.000Z',
};
const marca = { id: 'b1', kind: 'car' as const, name: 'Chery', nameKey: 'chery' };
const taller = { id: 's1', name: 'Lubri', nameKey: 'lubri' };

describe('limpiarDatosDeCuenta', () => {
  // Si quedara algo, el próximo que entre en el teléfono vería la flota del
  // anterior y su sesión mandaría escrituras ajenas.
  it('vacía flota, colas y suscripción', async () => {
    useVehicles.setState({
      vehicles: [vehiculo],
      cola: [entrada],
      rechazos: { v1: 'X' },
      activeVehicleId: 'v1',
    });
    useBrands.setState({ cola: [entrada], pendientes: { car: [marca], moto: [] } });
    useShops.setState({ cola: [entrada], pendientes: [taller] });
    useSuscripcion.setState({ suscripcion: {} as never, soporte: {} as never });
    await guardarFlota([vehiculo]);
    await guardarCola([entrada]);

    await limpiarDatosDeCuenta();

    expect(useVehicles.getState()).toMatchObject({
      vehicles: [],
      cola: [],
      rechazos: {},
      activeVehicleId: null,
    });
    expect(useBrands.getState()).toMatchObject({
      cola: [],
      pendientes: { car: [], moto: [] },
    });
    expect(useShops.getState()).toMatchObject({ cola: [], pendientes: [] });
    expect(useSuscripcion.getState()).toMatchObject({ suscripcion: null, soporte: null });
    expect(await leerFlota()).toEqual([]);
    expect(await leerCola()).toEqual([]);
  });

  it('apaga el bloqueo con biometría', async () => {
    useBloqueo.setState({ activado: true });
    await limpiarDatosDeCuenta();
    expect(useBloqueo.getState().activado).toBe(false);
  });

  // Los catálogos son de todos: vaciarlos dejaría el selector sin marcas
  // hasta que vuelva la señal.
  it('conserva los catálogos en memoria', async () => {
    useBrands.setState({ marcas: { car: [marca], moto: [] } });
    useShops.setState({ talleres: [taller] });

    await limpiarDatosDeCuenta();

    expect(useBrands.getState().marcas.car).toEqual([marca]);
    expect(useShops.getState().talleres).toEqual([taller]);
  });
});

// Una sesión caducada deja la flota y la cola esperando a su dueño. Si quien
// entra es otro, vería vehículos ajenos y enviaría esas escrituras como suyas.
describe('prepararCuenta', () => {
  beforeEach(async () => {
    useVehicles.setState({ vehicles: [vehiculo], cola: [entrada] });
    await guardarFlota([vehiculo]);
    await guardarCola([entrada]);
  });

  it('si vuelve la misma cuenta conserva todo, también lo pendiente', async () => {
    await guardarDueno('ana');

    await prepararCuenta('ana');

    expect(useVehicles.getState()).toMatchObject({ vehicles: [vehiculo], cola: [entrada] });
    expect(await leerCola()).toEqual([entrada]);
  });

  it('si entra otra cuenta no queda nada de la anterior', async () => {
    await guardarDueno('ana');

    await prepararCuenta('luis');

    expect(useVehicles.getState()).toMatchObject({ vehicles: [], cola: [] });
    expect(await leerFlota()).toEqual([]);
    expect(await leerCola()).toEqual([]);
    expect(await leerDueno()).toBe('luis');
  });

  // Datos de una versión anterior: sin saber de quién son, no se enseñan.
  it('sin dueño conocido también los borra', async () => {
    await limpiarDatosDeCuenta();
    useVehicles.setState({ vehicles: [vehiculo], cola: [entrada] });

    await prepararCuenta('luis');

    expect(useVehicles.getState()).toMatchObject({ vehicles: [], cola: [] });
    expect(await leerDueno()).toBe('luis');
  });

  it('cerrar sesión olvida al dueño', async () => {
    await guardarDueno('ana');
    await limpiarDatosDeCuenta();
    expect(await leerDueno()).toBeNull();
  });
});
