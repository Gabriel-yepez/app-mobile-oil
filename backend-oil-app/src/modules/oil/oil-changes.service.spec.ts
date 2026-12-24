import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import {
  InMemoryPlanUsageRepository,
  InMemorySubscriptionRepository,
  SIN_TOPES,
} from '../subscriptions/testing/in-memory-subscriptions';
import { OilService } from './oil.service';
import { OilCycleService } from './oil-cycle.service';
import { InMemoryVehicleRepository } from './testing/in-memory-vehicle.repository';
import { InMemoryOilChangeRepository } from './testing/in-memory-oil-change.repository';
import { InMemoryOdometerRepository } from './testing/in-memory-odometer.repository';

const utc = (s: string) => new Date(s);

const cambio = (km: number, fecha: string) => ({
  changedAt: utc(fecha),
  km,
  intervalKm: 5_000,
  intervalMonths: 6,
  oilBrand: 'Pennzoil',
  oilTag: 'Platinum',
  oilViscosity: '5W-30',
  oilSynthetic: true,
  shop: 'Lubricentro El Rápido',
  costUsd: 32,
});

describe('registrar un cambio de aceite', () => {
  let service: OilService;
  let vehicles: InMemoryVehicleRepository;
  let odometer: InMemoryOdometerRepository;
  let vehicleId: string;

  beforeEach(async () => {
    vehicles = new InMemoryVehicleRepository();
    const changes = new InMemoryOilChangeRepository();
    odometer = new InMemoryOdometerRepository();
    service = new OilService(
      vehicles,
      changes,
      odometer,
      new OilCycleService(vehicles, changes),
      // Este spec no mira los avisos: un notificador que no hace nada.
      { avisar: () => {} } as never,
      SIN_TOPES,
    );
    const v = await service.createVehicle('u1', {
      kind: 'CAR',
      brand: 'Toyota',
      model: 'Corolla',
      year: 2019,
      plate: 'AB123CD',
      color: '#111111',
      kmPerDay: 30,
    });
    vehicleId = v.id;
  });

  it('deja el espejo del ciclo actualizado', async () => {
    await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(45_000, '2026-06-04T00:00:00Z'),
    );
    const v = (await vehicles.findById(vehicleId))!;
    expect(v.lastChangeKm).toBe(45_000);
    expect(v.nextChangeKm).toBe(50_000);
  });

  it('escribe también una lectura de odómetro con source OIL_CHANGE', async () => {
    await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(45_000, '2026-06-04T00:00:00Z'),
    );
    const lectura = await odometer.findLatest(vehicleId);
    expect(lectura).toMatchObject({ km: 45_000, source: 'OIL_CHANGE' });
  });

  it('rechaza un km menor que el del cambio anterior', async () => {
    await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(45_000, '2026-06-04T00:00:00Z'),
    );
    await expect(
      service.registerOilChange(
        'u1',
        vehicleId,
        cambio(44_000, '2026-09-04T00:00:00Z'),
      ),
    ).rejects.toMatchObject({ response: { error: 'OIL_CHANGE_BACKWARDS' } });
  });

  it('no deja registrar en el vehículo de otro', async () => {
    await expect(
      service.registerOilChange(
        'u2',
        vehicleId,
        cambio(45_000, '2026-06-04T00:00:00Z'),
      ),
    ).rejects.toMatchObject({ response: { error: 'VEHICLE_NOT_FOUND' } });
  });

  it('al corregir el km el espejo lo sigue', async () => {
    const c = await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(48_000, '2026-06-04T00:00:00Z'),
    );
    await service.updateOilChange('u1', c.id, { km: 45_000 });

    const v = (await vehicles.findById(vehicleId))!;
    expect(v.lastChangeKm).toBe(45_000);
    expect(v.nextChangeKm).toBe(50_000);
  });

  it('al borrar el último cambio el espejo retrocede', async () => {
    await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(42_000, '2026-02-24T00:00:00Z'),
    );
    const ultimo = await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(45_000, '2026-06-04T00:00:00Z'),
    );

    await service.removeOilChange('u1', ultimo.id);

    expect((await vehicles.findById(vehicleId))!.lastChangeKm).toBe(42_000);
  });

  // Registrar un cambio escribe también su lectura de odómetro. Si corregirlo
  // o borrarlo la dejara atrás, el medidor seguiría contando desde el km malo.
  it('al corregir el km y la fecha, su lectura de odómetro los sigue', async () => {
    const c = await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(48_000, '2026-06-04T00:00:00Z'),
    );
    await service.updateOilChange('u1', c.id, {
      km: 45_000,
      changedAt: utc('2026-06-02T00:00:00Z'),
    });

    expect(await odometer.findLatest(vehicleId)).toMatchObject({
      km: 45_000,
      readAt: utc('2026-06-02T00:00:00Z'),
      source: 'OIL_CHANGE',
    });
  });

  it('al borrar un cambio se va también su lectura de odómetro', async () => {
    await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(42_000, '2026-02-24T00:00:00Z'),
    );
    const ultimo = await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(54_000, '2026-06-04T00:00:00Z'),
    );
    await service.removeOilChange('u1', ultimo.id);

    expect((await odometer.findLatest(vehicleId))!.km).toBe(42_000);
  });

  it('corregir o borrar no toca la lectura que el usuario reportó a mano', async () => {
    const c = await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(45_000, '2026-06-04T00:00:00Z'),
    );
    const hoy = utc('2026-07-04T00:00:00Z');
    await service.reportOdometer('u1', vehicleId, 45_900, hoy);
    await service.updateOilChange('u1', c.id, { km: 44_000 });
    await service.removeOilChange('u1', c.id);

    expect(await odometer.findLatest(vehicleId)).toMatchObject({
      km: 45_900,
      source: 'MANUAL',
    });
  });

  it('no deja borrar el cambio de un vehículo ajeno', async () => {
    const c = await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(45_000, '2026-06-04T00:00:00Z'),
    );
    await expect(service.removeOilChange('u2', c.id)).rejects.toMatchObject({
      response: { error: 'VEHICLE_NOT_FOUND' },
    });
  });

  describe('corregir uno que tiene otros antes y después', () => {
    let medio: string;

    beforeEach(async () => {
      for (const [km, fecha] of [
        [40_000, '2026-01-04T00:00:00Z'],
        [45_000, '2026-06-04T00:00:00Z'],
        [50_000, '2026-11-04T00:00:00Z'],
      ] as const) {
        const c = await service.registerOilChange(
          'u1',
          vehicleId,
          cambio(km, fecha),
        );
        if (km === 45_000) medio = c.id;
      }
    });

    it.each([
      ['menor que el anterior', { km: 39_000 }],
      ['mayor que el siguiente', { km: 51_000 }],
      ['fecha que lo deja fuera de orden', { changedAt: utc('2026-12-04') }],
    ])('rechaza %s y no toca nada', async (_caso, patch) => {
      await expect(
        service.updateOilChange('u1', medio, patch),
      ).rejects.toMatchObject({
        response: { error: 'OIL_CHANGE_OUT_OF_ORDER' },
      });
      const { items } = await service.listOilChanges('u1', vehicleId);
      expect(items.map((c) => c.km)).toEqual([50_000, 45_000, 40_000]);
    });

    it('acepta uno que cuadra, bordes incluidos', async () => {
      for (const km of [40_000, 47_000, 50_000]) {
        const r = await service.updateOilChange('u1', medio, { km });
        expect(r.km).toBe(km);
      }
    });

    it('sin tocar km ni fecha no compara: un dato viejo no bloquea el resto', async () => {
      const viejo = await service.registerOilChange(
        'u1',
        vehicleId,
        cambio(60_000, '2026-03-04T00:00:00Z'),
      );
      const r = await service.updateOilChange('u1', viejo.id, { costUsd: 10 });
      expect(r.costUsd).toBe(10);
    });
  });
});

describe('registrar un cambio con id del cliente', () => {
  let service: OilService;
  let changes: InMemoryOilChangeRepository;
  let odometer: InMemoryOdometerRepository;
  let vehicleId: string;
  const ID = '3f1c2b4a-0000-4000-8000-0000000000aa';

  beforeEach(async () => {
    const vehicles = new InMemoryVehicleRepository();
    changes = new InMemoryOilChangeRepository();
    odometer = new InMemoryOdometerRepository();
    service = new OilService(
      vehicles,
      changes,
      odometer,
      new OilCycleService(vehicles, changes),
      // Este spec no mira los avisos: un notificador que no hace nada.
      { avisar: () => {} } as never,
      SIN_TOPES,
    );
    const v = await service.createVehicle('u1', {
      kind: 'CAR',
      brand: 'Toyota',
      model: 'Corolla',
      year: 2019,
      plate: 'AB123CD',
      color: '#111111',
      kmPerDay: 30,
    });
    vehicleId = v.id;
  });

  it('usa el id que manda la app', async () => {
    const c = await service.registerOilChange('u1', vehicleId, {
      ...cambio(45_000, '2026-06-04T00:00:00Z'),
      id: ID,
    });
    expect(c.id).toBe(ID);
  });

  it('el reintento NO abre un ciclo nuevo', async () => {
    // Registrar dos veces el mismo cambio significaría reiniciar la barra sin
    // que el usuario haya hecho nada: el peor síntoma de un reintento mal
    // manejado.
    const datos = { ...cambio(45_000, '2026-06-04T00:00:00Z'), id: ID };
    await service.registerOilChange('u1', vehicleId, datos);
    await service.registerOilChange('u1', vehicleId, datos);

    expect(await changes.findByVehicle(vehicleId)).toHaveLength(1);
  });

  it('el reintento tampoco duplica la lectura de odómetro', async () => {
    const datos = { ...cambio(45_000, '2026-06-04T00:00:00Z'), id: ID };
    await service.registerOilChange('u1', vehicleId, datos);
    await service.registerOilChange('u1', vehicleId, datos);

    const estado = await service.getOilStatus(
      'u1',
      vehicleId,
      new Date('2026-06-04T00:00:00Z'),
    );
    expect(estado.odometer?.km).toBe(45_000);
  });

  it('el cambio de un vehículo ajeno responde VEHICLE_NOT_FOUND', async () => {
    const datos = { ...cambio(45_000, '2026-06-04T00:00:00Z'), id: ID };
    await service.registerOilChange('u1', vehicleId, datos);
    await expect(
      service.registerOilChange('u2', vehicleId, datos),
    ).rejects.toMatchObject({ response: { error: 'VEHICLE_NOT_FOUND' } });
  });
});

describe('historial del vehículo', () => {
  let service: OilService;
  let vehicleId: string;

  beforeEach(async () => {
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
    const v = await service.createVehicle('u1', {
      kind: 'CAR',
      brand: 'Toyota',
      model: 'Corolla',
      year: 2019,
      plate: 'AB123CD',
      color: '#111111',
      kmPerDay: 30,
    });
    vehicleId = v.id;

    for (const [fecha, km] of [
      ['2025-06-04T00:00:00Z', 35_000],
      ['2025-12-04T00:00:00Z', 40_000],
      ['2026-06-04T00:00:00Z', 45_000],
    ] as [string, number][]) {
      await service.registerOilChange('u1', vehicleId, cambio(km, fecha));
    }
  });

  it('devuelve del más nuevo al más viejo', async () => {
    const { items } = await service.listOilChanges('u1', vehicleId);
    expect(items.map((c) => c.km)).toEqual([45_000, 40_000, 35_000]);
  });

  it('sin más páginas, nextCursor es null', async () => {
    const { nextCursor } = await service.listOilChanges('u1', vehicleId);
    expect(nextCursor).toBeNull();
  });

  it('pagina con cursor', async () => {
    const p1 = await service.listOilChanges('u1', vehicleId, { limit: 2 });
    expect(p1.items.map((c) => c.km)).toEqual([45_000, 40_000]);
    expect(p1.nextCursor).not.toBeNull();

    const p2 = await service.listOilChanges('u1', vehicleId, {
      limit: 2,
      cursor: p1.nextCursor!,
    });
    expect(p2.items.map((c) => c.km)).toEqual([35_000]);
    // La última página no ofrece otra: sin esto la app pagina para siempre.
    expect(p2.nextCursor).toBeNull();
  });

  it('recorta un limit desmedido en vez de bajar la tabla entera', async () => {
    const { items } = await service.listOilChanges('u1', vehicleId, {
      limit: 100_000,
    });
    expect(items).toHaveLength(3);
  });

  it('no devuelve el historial de un vehículo ajeno', async () => {
    await expect(service.listOilChanges('u2', vehicleId)).rejects.toMatchObject(
      { response: { error: 'VEHICLE_NOT_FOUND' } },
    );
  });
});

describe('alertas resueltas en el historial', () => {
  let service: OilService;
  let vehicleId: string;

  beforeEach(async () => {
    const vehicles = new InMemoryVehicleRepository();
    const changes = new InMemoryOilChangeRepository();
    const odometer = new InMemoryOdometerRepository();
    service = new OilService(
      vehicles,
      changes,
      odometer,
      new OilCycleService(vehicles, changes),
      { avisar: () => {} } as never,
      SIN_TOPES,
    );
    const v = await service.createVehicle('u1', {
      kind: 'CAR',
      brand: 'Toyota',
      model: 'Corolla',
      year: 2019,
      plate: 'AB123CD',
      color: '#111111',
      kmPerDay: 30,
    });
    vehicleId = v.id;

    // Ciclos de 5.000 km / 6 meses:
    //   35.000 → primer cambio, no había ciclo
    //   36.000 → adelantado, quedaba el 80%: no hubo alerta
    //   40.200 → quedaba el 16%: resolvió un warn
    //   45.600 → pasado el límite de km: resolvió un danger
    for (const [fecha, km] of [
      ['2025-01-10T00:00:00Z', 35_000],
      ['2025-02-10T00:00:00Z', 36_000],
      ['2025-05-10T00:00:00Z', 40_200],
      ['2025-08-10T00:00:00Z', 45_600],
    ] as [string, number][]) {
      await service.registerOilChange('u1', vehicleId, cambio(km, fecha));
    }
  });

  it('marca cada cambio con la alerta que atendió', async () => {
    const { items } = await service.listOilChanges('u1', vehicleId);
    expect(items.map((c) => [c.km, c.resolvedAlert])).toEqual([
      [45_600, 'danger'],
      [40_200, 'warn'],
      [36_000, null],
      [35_000, null],
    ]);
  });

  // El anterior del último de una página vive en la página siguiente: sin
  // buscarlo, el borde de cada página saldría siempre como "sin alerta".
  it('resuelve bien el último cambio de una página', async () => {
    const p1 = await service.listOilChanges('u1', vehicleId, { limit: 2 });
    expect(p1.items.map((c) => c.resolvedAlert)).toEqual(['danger', 'warn']);

    const p2 = await service.listOilChanges('u1', vehicleId, {
      limit: 1,
      cursor: p1.nextCursor!,
    });
    expect(p2.items[0].resolvedAlert).toBeNull();
  });

  it('el cambio recién registrado ya dice qué alerta resolvió', async () => {
    const r = await service.registerOilChange(
      'u1',
      vehicleId,
      cambio(51_000, '2025-11-10T00:00:00Z'),
    );
    // 5.400 de 5.000 km: estaba vencido.
    expect(r.resolvedAlert).toBe('danger');
  });

  it('al corregir el km se recalcula', async () => {
    const { items } = await service.listOilChanges('u1', vehicleId, {
      limit: 1,
    });
    const r = await service.updateOilChange('u1', items[0].id, { km: 41_000 });
    // 41.000 sobre el ciclo de 40.200: le quedaba casi todo.
    expect(r.resolvedAlert).toBeNull();
  });
});

describe('historial según el plan', () => {
  const AHORA = new Date('2026-09-26T15:00:00.000Z');
  let service: OilService;
  let subs: InMemorySubscriptionRepository;
  let vehicleId: string;

  beforeEach(async () => {
    const vehicles = new InMemoryVehicleRepository();
    const changes = new InMemoryOilChangeRepository();
    subs = new InMemorySubscriptionRepository();
    service = new OilService(
      vehicles,
      changes,
      new InMemoryOdometerRepository(),
      new OilCycleService(vehicles, changes),
      { avisar: () => {} } as never,
      new SubscriptionsService(subs, new InMemoryPlanUsageRepository()),
    );
    const v = await service.createVehicle('u1', {
      kind: 'CAR',
      brand: 'Toyota',
      model: 'Corolla',
      year: 2019,
      plate: 'AB123CD',
      color: '#111111',
      kmPerDay: 30,
    });
    vehicleId = v.id;

    // Dos de hace más de 12 meses y dos dentro de la ventana.
    for (const [fecha, km] of [
      ['2024-06-01T00:00:00Z', 30_000],
      ['2025-03-01T00:00:00Z', 35_000],
      ['2025-10-01T00:00:00Z', 40_000],
      ['2026-05-01T00:00:00Z', 45_000],
    ] as [string, number][]) {
      await service.registerOilChange('u1', vehicleId, cambio(km, fecha));
    }
  });

  it('el gratis ve solo los últimos 12 meses y sabe cuántos quedaron fuera', async () => {
    const r = await service.listOilChanges('u1', vehicleId, {}, AHORA);
    expect(r.items.map((c) => c.km)).toEqual([45_000, 40_000]);
    expect(r.hiddenByPlan).toBe(2);
  });

  // Paginando dentro de la ventana, la última página no puede ofrecer otra
  // que solo traería lo oculto.
  it('la paginación del gratis termina en el borde de la ventana', async () => {
    const p1 = await service.listOilChanges(
      'u1',
      vehicleId,
      { limit: 1 },
      AHORA,
    );
    const p2 = await service.listOilChanges(
      'u1',
      vehicleId,
      { limit: 1, cursor: p1.nextCursor! },
      AHORA,
    );
    expect(p2.items.map((c) => c.km)).toEqual([40_000]);
    expect(p2.nextCursor).toBeNull();
  });

  // Ocultar no es borrar: la alerta que resolvió el primero visible se sigue
  // calculando con su predecesor real, aunque ese ya no se muestre.
  it('lo oculto sigue contando para calcular la alerta resuelta', async () => {
    const r = await service.listOilChanges('u1', vehicleId, {}, AHORA);
    // 40.000 sobre el ciclo de 35.000 (7 meses): vencido por tiempo.
    expect(r.items[1].resolvedAlert).toBe('danger');
  });

  it('el pro ve todo, sin nada oculto', async () => {
    subs.filas.set('u1', { plan: 'PRO', expiresAt: null });
    const r = await service.listOilChanges('u1', vehicleId, {}, AHORA);
    expect(r.items).toHaveLength(4);
    expect(r.hiddenByPlan).toBe(0);
  });
});
