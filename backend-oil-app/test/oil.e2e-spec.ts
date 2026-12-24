import 'dotenv/config';
import { randomUUID } from 'node:crypto';
// Mismo motivo que en auth.e2e: el e2e crea más cuentas por minuto que el
// límite real. Debe fijarse ANTES de importar AppModule.
process.env.THROTTLE_AUTH_LIMIT = '1000';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/infra/prisma/prisma.service';
import { emailE2E, limpiarUsuariosE2E } from './support/e2e-db';

const nuevoUsuario = () => ({
  fullName: 'Luis Guerrero',
  cedula: `V${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
  email: emailE2E('oil'),
  phone: '+58 414 528 9012',
  state: 'Distrito Capital',
  city: 'Caracas',
  password: 'Clave#2026',
});

const nuevoVehiculo = () => ({
  kind: 'CAR',
  brand: 'Toyota',
  model: 'Corolla',
  year: 2019,
  plate: `AB${Math.floor(1000 + Math.random() * 8999)}`,
  color: '#1E88E5',
  kmPerDay: 40,
});

// `res.body` de supertest es `any`: se tipan las respuestas para que un cambio
// de forma salga como error de tipos y no como un test que pasa de milagro.
type CuerpoVehiculo = { id: string; plate: string; kmPerDaySource: string };
type CuerpoEstado = {
  vehicleId: string;
  computedAt: string;
  gauge: {
    pct: number;
    status: 'ok' | 'warn' | 'danger';
    limitedBy: 'km' | 'time';
    kmLeft: number;
    daysLeft: number;
  } | null;
  odometer: { km: number; source: 'reported' | 'estimated' } | null;
  cycle: { nextChangeKm: number; intervalMonths: number } | null;
  oil: { viscosity: string; brand: string } | null;
};
type CuerpoError = { statusCode: number; error: string; message: string };

const veh = (r: request.Response): CuerpoVehiculo => r.body as CuerpoVehiculo;
const est = (r: request.Response): CuerpoEstado => r.body as CuerpoEstado;
const err = (r: request.Response): CuerpoError => r.body as CuerpoError;

describe('Estado del aceite (e2e)', () => {
  let app: INestApplication;
  const http = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);

  let prisma: PrismaService;
  let token: string;
  let vehiculoId: string;

  const registrar = async (): Promise<string> => {
    const r = await http()
      .post('/api/v1/auth/register')
      .send(nuevoUsuario())
      .expect(201);
    return (r.body as { accessToken: string }).accessToken;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    // Escucha UNA vez y atado a 127.0.0.1, no app.init(): ver test/setup-env.ts.
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);

    token = await registrar();
    const v = await http()
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(nuevoVehiculo())
      .expect(201);
    vehiculoId = veh(v).id;
  });

  afterAll(async () => {
    await limpiarUsuariosE2E(prisma);
    await app.close();
  });

  it('flujo completo: cambio → estado → lectura manual', async () => {
    await http()
      .post(`/api/v1/vehicles/${vehiculoId}/oil-changes`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        changedAt: '2026-06-04T00:00:00.000Z',
        km: 45000,
        intervalKm: 5000,
        intervalMonths: 6,
        oilBrand: 'Pennzoil',
        oilTag: 'Platinum',
        oilViscosity: '5W-30',
        oilSynthetic: true,
        shop: 'Lubricentro El Rápido',
        costUsd: 32,
      })
      .expect(201);

    const estado = await http()
      .get(`/api/v1/vehicles/${vehiculoId}/oil-status`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(est(estado).cycle?.nextChangeKm).toBe(50000);
    expect(est(estado).oil?.viscosity).toBe('5W-30');
    expect(['km', 'time']).toContain(est(estado).gauge?.limitedBy);
    // El cambio es del pasado, así que el odómetro viene proyectado.
    expect(est(estado).odometer?.source).toBe('estimated');

    const reanclado = await http()
      .post(`/api/v1/vehicles/${vehiculoId}/odometer`)
      .set('Authorization', `Bearer ${token}`)
      .send({ km: 47250 })
      .expect(201);

    expect(est(reanclado).odometer).toMatchObject({
      km: 47250,
      source: 'reported',
    });
  });

  it('el vehículo de otro usuario responde 404 VEHICLE_NOT_FOUND', async () => {
    const otro = await registrar();
    const r = await http()
      .get(`/api/v1/vehicles/${vehiculoId}/oil-status`)
      .set('Authorization', `Bearer ${otro}`)
      .expect(404);
    expect(err(r).error).toBe('VEHICLE_NOT_FOUND');
  });

  it('una lectura hacia atrás responde 422 ODOMETER_BACKWARDS', async () => {
    const r = await http()
      .post(`/api/v1/vehicles/${vehiculoId}/odometer`)
      .set('Authorization', `Bearer ${token}`)
      .send({ km: 100 })
      .expect(422);
    expect(err(r).error).toBe('ODOMETER_BACKWARDS');
  });

  it('corregir y borrar un cambio no choca con la ruta de :id', async () => {
    // Regresión: @Patch(':id') declarado antes que @Patch('oil-changes/:changeId')
    // hace que 'oil-changes' se lea como un id de vehículo y el ParseUUIDPipe
    // devuelva 400. El orden de declaración ES el contrato acá.
    const creado = await http()
      .post(`/api/v1/vehicles/${vehiculoId}/oil-changes`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        changedAt: '2026-07-04T00:00:00.000Z',
        km: 48000,
        intervalKm: 5000,
        intervalMonths: 6,
        oilBrand: 'Mobil',
        oilTag: '1',
        oilViscosity: '5W-40',
        oilSynthetic: true,
      })
      .expect(201);
    const changeId = (creado.body as { id: string }).id;

    await http()
      .patch(`/api/v1/vehicles/oil-changes/${changeId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ km: 48500 })
      .expect(200);

    // Contra la base de verdad: la lectura del odómetro sigue a la corrección
    // y se va con el cambio.
    const lecturas = () =>
      app.get(PrismaService).odometerReading.findMany({
        where: { vehicleId: vehiculoId, km: { in: [48000, 48500] } },
        select: { km: true },
      });
    expect(await lecturas()).toEqual([{ km: 48500 }]);

    await http()
      .delete(`/api/v1/vehicles/oil-changes/${changeId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    expect(await lecturas()).toEqual([]);
  });

  it('al borrar el cambio que midió el ritmo vuelve el declarado', async () => {
    const v = await http()
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(nuevoVehiculo())
      .expect(201);
    const id = veh(v).id;
    const ritmo = async () => {
      const row = await prisma.vehicle.findUniqueOrThrow({ where: { id } });
      return [Number(row.kmPerDay), row.kmPerDaySource];
    };

    let ultimo = '';
    for (const [changedAt, km] of [
      ['2026-02-24T00:00:00.000Z', 42_000],
      ['2026-06-04T00:00:00.000Z', 60_000],
    ] as const) {
      const r = await http()
        .post(`/api/v1/vehicles/${id}/oil-changes`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          changedAt,
          km,
          intervalKm: 5000,
          intervalMonths: 6,
          oilBrand: 'Pennzoil',
          oilTag: 'Platinum',
          oilViscosity: '5W-30',
          oilSynthetic: true,
        })
        .expect(201);
      ultimo = veh(r).id;
    }
    expect(await ritmo()).toEqual([180, 'MEASURED']);

    await http()
      .delete(`/api/v1/vehicles/oil-changes/${ultimo}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    expect(await ritmo()).toEqual([40, 'DECLARED']);
  });

  it('editar y borrar un vehículo', async () => {
    const creado = await http()
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(nuevoVehiculo())
      .expect(201);
    const id = veh(creado).id;

    await http()
      .patch(`/api/v1/vehicles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ color: '#FF0000' })
      .expect(200)
      .expect((r) =>
        expect((r.body as { color: string }).color).toBe('#FF0000'),
      );

    await http()
      .delete(`/api/v1/vehicles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
  });

  it('crear dos veces con el mismo id responde 200 y no duplica', async () => {
    const cuerpo = { ...nuevoVehiculo(), id: randomUUID() };

    await http()
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo)
      .expect(201);
    await http()
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo)
      .expect(200);

    const lista = await http()
      .get('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const suyos = (lista.body as { id: string }[]).filter(
      (v) => v.id === cuerpo.id,
    );
    expect(suyos).toHaveLength(1);
  });

  it('el historial viene paginado', async () => {
    const r = await http()
      .get(`/api/v1/vehicles/${vehiculoId}/oil-changes?limit=1`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const page = r.body as { items: unknown[]; nextCursor: string | null };
    expect(page.items).toHaveLength(1);
    expect(page).toHaveProperty('nextCursor');
  });

  it('la lista trae el gauge de cada vehículo', async () => {
    const r = await http()
      .get('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const lista = r.body as { id: string; gauge: unknown }[];
    const elNuestro = lista.find((v) => v.id === vehiculoId)!;
    expect(elNuestro).toHaveProperty('gauge');
    expect(elNuestro.gauge).not.toBeNull();
  });

  const cambioE2E = (km: number, changedAt: string) => ({
    changedAt,
    km,
    intervalKm: 5000,
    intervalMonths: 6,
    oilBrand: 'Pennzoil',
    oilTag: 'Platinum',
    oilViscosity: '5W-30',
    oilSynthetic: true,
  });

  it('el historial dice qué alerta resolvió cada cambio', async () => {
    const v = await http()
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(nuevoVehiculo())
      .expect(201);
    const id = veh(v).id;

    await http()
      .post(`/api/v1/vehicles/${id}/oil-changes`)
      .set('Authorization', `Bearer ${token}`)
      .send(cambioE2E(45000, '2026-01-10T00:00:00.000Z'))
      .expect(201);
    // 5.800 km sobre un intervalo de 5.000: se hizo vencido.
    const segundo = await http()
      .post(`/api/v1/vehicles/${id}/oil-changes`)
      .set('Authorization', `Bearer ${token}`)
      .send(cambioE2E(50800, '2026-04-10T00:00:00.000Z'))
      .expect(201);
    expect((segundo.body as { resolvedAlert: unknown }).resolvedAlert).toBe(
      'danger',
    );

    const r = await http()
      .get(`/api/v1/vehicles/${id}/oil-changes`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const { items } = r.body as {
      items: { km: number; resolvedAlert: string | null }[];
    };
    expect(items.map((c) => [c.km, c.resolvedAlert])).toEqual([
      [50800, 'danger'],
      [45000, null],
    ]);
  });

  it('posponer y reactivar la alerta queda guardado en la base', async () => {
    const puesto = await http()
      .put(`/api/v1/vehicles/${vehiculoId}/alert-snooze`)
      .set('Authorization', `Bearer ${token}`)
      .send({ days: 3 })
      .expect(200);
    const hasta = (puesto.body as { alertSnoozedUntil: string | null })
      .alertSnoozedUntil;
    expect(hasta).not.toBeNull();
    // La respuesta trae el medidor: la app la usa tal cual.
    expect(puesto.body).toHaveProperty('gauge');

    const fila = await prisma.vehicle.findUnique({ where: { id: vehiculoId } });
    expect(fila?.alertSnoozedUntil?.toISOString()).toBe(hasta);

    const quitado = await http()
      .delete(`/api/v1/vehicles/${vehiculoId}/alert-snooze`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(
      (quitado.body as { alertSnoozedUntil: string | null }).alertSnoozedUntil,
    ).toBeNull();
  });

  it.each([0, 31, 2.5])(
    'posponer %p días responde 400 VALIDATION_ERROR',
    async (days) => {
      const r = await http()
        .put(`/api/v1/vehicles/${vehiculoId}/alert-snooze`)
        .set('Authorization', `Bearer ${token}`)
        .send({ days })
        .expect(400);
      expect(err(r).error).toBe('VALIDATION_ERROR');
    },
  );

  it('sin token responde 401', async () => {
    await http().get(`/api/v1/vehicles/${vehiculoId}/oil-status`).expect(401);
  });
});
