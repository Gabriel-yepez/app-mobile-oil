import { SIN_TOPES } from '../subscriptions/testing/in-memory-subscriptions';
import { OilService } from './oil.service';
import { OilCycleService } from './oil-cycle.service';
import { InMemoryVehicleRepository } from './testing/in-memory-vehicle.repository';
import { InMemoryOilChangeRepository } from './testing/in-memory-oil-change.repository';
import { InMemoryOdometerRepository } from './testing/in-memory-odometer.repository';

const nuevoVehiculo = {
  kind: 'CAR' as const,
  brand: 'Toyota',
  model: 'Corolla',
  year: 2019,
  plate: 'AB123CD',
  color: '#111111',
  kmPerDay: 30,
};

describe('OilService — alcance por usuario', () => {
  let service: OilService;

  beforeEach(() => {
    const vehicles = new InMemoryVehicleRepository();
    const changes = new InMemoryOilChangeRepository();
    const odometer = new InMemoryOdometerRepository();
    service = new OilService(
      vehicles,
      changes,
      odometer,
      new OilCycleService(vehicles, changes),
      // Este spec no mira los avisos: un notificador que no hace nada.
      { avisar: () => {} } as never,
      SIN_TOPES,
    );
  });

  it('crea el vehículo con el ritmo declarado', async () => {
    const v = await service.createVehicle('u1', nuevoVehiculo);
    expect(v.kmPerDay).toBe(30);
    expect(v.kmPerDaySource).toBe('DECLARED');
  });

  it('lista solo los vehículos del usuario', async () => {
    await service.createVehicle('u1', nuevoVehiculo);
    await service.createVehicle('u2', { ...nuevoVehiculo, plate: 'XY999ZZ' });

    const mios = await service.listVehicles('u1');
    expect(mios).toHaveLength(1);
    expect(mios[0].plate).toBe('AB123CD');
  });

  it('el vehículo de otro usuario responde VEHICLE_NOT_FOUND', async () => {
    const v = await service.createVehicle('u1', nuevoVehiculo);
    await expect(service.getOwnedVehicle('u2', v.id)).rejects.toMatchObject({
      response: { error: 'VEHICLE_NOT_FOUND' },
    });
  });

  it('un id inexistente responde VEHICLE_NOT_FOUND', async () => {
    await expect(
      service.getOwnedVehicle('u1', 'no-existe'),
    ).rejects.toMatchObject({ response: { error: 'VEHICLE_NOT_FOUND' } });
  });
});

describe('crear vehículo con id del cliente', () => {
  let service: OilService;
  const ID = '3f1c2b4a-0000-4000-8000-000000000001';

  beforeEach(() => {
    const vehicles = new InMemoryVehicleRepository();
    const changes = new InMemoryOilChangeRepository();
    const odometer = new InMemoryOdometerRepository();
    service = new OilService(
      vehicles,
      changes,
      odometer,
      new OilCycleService(vehicles, changes),
      // Este spec no mira los avisos: un notificador que no hace nada.
      { avisar: () => {} } as never,
      SIN_TOPES,
    );
  });

  it('usa el id que manda la app', async () => {
    const v = await service.createVehicle('u1', { ...nuevoVehiculo, id: ID });
    expect(v.id).toBe(ID);
  });

  it('el mismo id dos veces devuelve el existente, no duplica', async () => {
    // El caso real: la cola reintentó porque el envío se cortó DESPUÉS de que
    // el servidor guardó.
    const a = await service.createVehicle('u1', { ...nuevoVehiculo, id: ID });
    const b = await service.createVehicle('u1', {
      ...nuevoVehiculo,
      id: ID,
      brand: 'Otra',
    });

    expect(b.id).toBe(a.id);
    // No se modifica: si el cuerpo difiere, gana lo ya guardado. Para
    // cambiarlo está PATCH.
    expect(b.brand).toBe('Toyota');
    expect(await service.listVehicles('u1')).toHaveLength(1);
  });

  it('un id de OTRO usuario responde VEHICLE_NOT_FOUND', async () => {
    await service.createVehicle('u1', { ...nuevoVehiculo, id: ID });
    await expect(
      service.createVehicle('u2', { ...nuevoVehiculo, id: ID }),
    ).rejects.toMatchObject({ response: { error: 'VEHICLE_NOT_FOUND' } });
  });

  it('la matrícula repetida del mismo usuario responde PLATE_TAKEN', async () => {
    await service.createVehicle('u1', nuevoVehiculo);
    await expect(
      service.createVehicle('u1', { ...nuevoVehiculo }),
    ).rejects.toMatchObject({ response: { error: 'PLATE_TAKEN' } });
  });

  it('la misma matrícula en OTRO usuario sí se permite', async () => {
    await service.createVehicle('u1', nuevoVehiculo);
    const v = await service.createVehicle('u2', nuevoVehiculo);
    expect(v.plate).toBe(nuevoVehiculo.plate);
  });
});

describe('editar y borrar vehículo', () => {
  let service: OilService;

  const cambio = (km: number, fecha: string) => ({
    changedAt: new Date(fecha),
    km,
    intervalKm: 5_000,
    intervalMonths: 6,
    oilBrand: 'Pennzoil',
    oilTag: 'Platinum',
    oilViscosity: '5W-30',
    oilSynthetic: true,
    shop: null,
    costUsd: null,
  });

  beforeEach(() => {
    const vehicles = new InMemoryVehicleRepository();
    const changes = new InMemoryOilChangeRepository();
    const odometer = new InMemoryOdometerRepository();
    service = new OilService(
      vehicles,
      changes,
      odometer,
      new OilCycleService(vehicles, changes),
      // Este spec no mira los avisos: un notificador que no hace nada.
      { avisar: () => {} } as never,
      SIN_TOPES,
    );
  });

  it('edita la ficha', async () => {
    const v = await service.createVehicle('u1', nuevoVehiculo);
    const r = await service.updateVehicle('u1', v.id, { color: '#FF0000' });
    expect(r.color).toBe('#FF0000');
  });

  it('cambiar kmPerDay a mano devuelve la fuente a DECLARED', async () => {
    // El usuario está pisando lo medido a propósito. El próximo ciclo medido
    // lo vuelve a calibrar solo.
    const v = await service.createVehicle('u1', nuevoVehiculo);
    await service.registerOilChange(
      'u1',
      v.id,
      cambio(42_000, '2026-02-24T00:00:00Z'),
    );
    await service.registerOilChange(
      'u1',
      v.id,
      cambio(45_000, '2026-06-04T00:00:00Z'),
    );
    expect((await service.getOwnedVehicle('u1', v.id)).kmPerDaySource).toBe(
      'MEASURED',
    );

    const r = await service.updateVehicle('u1', v.id, { kmPerDay: 80 });
    expect(r.kmPerDay).toBe(80);
    expect(r.kmPerDaySource).toBe('DECLARED');
    // Y es a este al que se vuelve si un día no queda nada que medir.
    expect(r.kmPerDayDeclared).toBe(80);
  });

  it('editar la ficha NO toca el espejo del ciclo', async () => {
    const v = await service.createVehicle('u1', nuevoVehiculo);
    await service.registerOilChange(
      'u1',
      v.id,
      cambio(45_000, '2026-06-04T00:00:00Z'),
    );
    await service.updateVehicle('u1', v.id, { color: '#FF0000' });

    const r = await service.getOwnedVehicle('u1', v.id);
    expect(r.lastChangeKm).toBe(45_000);
    expect(r.nextChangeKm).toBe(50_000);
  });

  it('no deja editar el vehículo de otro', async () => {
    const v = await service.createVehicle('u1', nuevoVehiculo);
    await expect(
      service.updateVehicle('u2', v.id, { color: '#FF0000' }),
    ).rejects.toMatchObject({ response: { error: 'VEHICLE_NOT_FOUND' } });
  });

  it('borra el vehículo', async () => {
    const v = await service.createVehicle('u1', nuevoVehiculo);
    await service.removeVehicle('u1', v.id);
    expect(await service.listVehicles('u1')).toHaveLength(0);
  });

  it('no deja borrar el vehículo de otro', async () => {
    const v = await service.createVehicle('u1', nuevoVehiculo);
    await expect(service.removeVehicle('u2', v.id)).rejects.toMatchObject({
      response: { error: 'VEHICLE_NOT_FOUND' },
    });
  });
});

describe('OilService — aviso inmediato por push', () => {
  let service: OilService;
  let avisados: string[];
  let notifier: { avisar: (userId: string) => void };

  // El aviso es fuego y olvido: PushEventNotifier.avisar no devuelve promesa.
  // Sin vaciar la cola de microtareas, la aserción corre ANTES que el despacho
  // y el test fallaría por carrera, no por un error real.
  const vaciarCola = () => new Promise((r) => setImmediate(r));

  const nuevoCambio = () => ({
    changedAt: new Date('2026-09-20T00:00:00.000Z'),
    km: 50_000,
    intervalKm: 5_000,
    intervalMonths: 6,
    oilBrand: 'Mobil',
    oilTag: 'Super',
    oilViscosity: '20W50',
    oilSynthetic: false,
    shop: null,
    costUsd: null,
  });

  beforeEach(() => {
    avisados = [];
    const vehicles = new InMemoryVehicleRepository();
    const changes = new InMemoryOilChangeRepository();
    const odometer = new InMemoryOdometerRepository();

    notifier = {
      avisar: (userId: string) => {
        avisados.push(userId);
      },
    };

    service = new OilService(
      vehicles,
      changes,
      odometer,
      new OilCycleService(vehicles, changes),
      notifier as never,
      SIN_TOPES,
    );
  });

  it('avisa al usuario después de registrar una lectura de odómetro', async () => {
    const v = await service.createVehicle('u1', nuevoVehiculo);

    await service.reportOdometer('u1', v.id, 52_000);
    await vaciarCola();

    expect(avisados).toEqual(['u1']);
  });

  it('avisa al usuario después de registrar un cambio de aceite', async () => {
    const v = await service.createVehicle('u1', nuevoVehiculo);

    await service.registerOilChange('u1', v.id, nuevoCambio());
    await vaciarCola();

    expect(avisados).toEqual(['u1']);
  });

  // Que un aviso fallido no tumbe la operación es garantía de
  // PushEventNotifier, no de acá: ver push-event-notifier.service.spec.ts. Es
  // a propósito que OilService no lleve un try/catch alrededor de `avisar` —
  // el notificador existe justamente para que nadie tenga que ponerlo.
});
