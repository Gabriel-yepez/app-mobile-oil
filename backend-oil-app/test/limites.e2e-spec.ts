import 'dotenv/config';
// Al revés que el resto de suites: acá se prueba el límite de verdad, así que
// se fija el valor de producción. Antes de importar AppModule, que lee el
// entorno al construirse.
process.env.THROTTLE_AUTH_LIMIT = '5';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

type Metodo = 'get' | 'post' | 'put' | 'patch' | 'delete';

const ID = '00000000-0000-4000-8000-000000000000';

// Las que verifican o dejan adivinar una credencial. Si agregas otra, va acá:
// el estricto ya no se hereda, y olvidarlo la deja a 100 intentos por minuto.
const SENSIBLES: [Metodo, string][] = [
  ['post', '/auth/register'],
  ['post', '/auth/login'],
  ['delete', '/auth/me'],
  ['post', '/auth/password/forgot'],
  ['post', '/auth/password/verify'],
  ['post', '/auth/password/reset'],
];

const NORMALES: [Metodo, string][] = [
  ['post', '/auth/refresh'],
  ['post', '/auth/logout'],
  ['get', '/auth/me'],
  ['patch', '/auth/me'],
  ['get', '/vehicles'],
  ['post', '/vehicles'],
  ['patch', `/vehicles/${ID}`],
  ['delete', `/vehicles/${ID}`],
  ['put', `/vehicles/${ID}/alert-snooze`],
  ['delete', `/vehicles/${ID}/alert-snooze`],
  ['get', `/vehicles/${ID}/oil-status`],
  ['post', `/vehicles/${ID}/odometer`],
  ['post', `/vehicles/${ID}/oil-changes`],
  ['get', `/vehicles/${ID}/oil-changes`],
  ['patch', `/vehicles/oil-changes/${ID}`],
  ['delete', `/vehicles/oil-changes/${ID}`],
  ['get', '/brands'],
  ['post', '/brands'],
  ['get', '/shops'],
  ['post', '/shops'],
  ['get', '/colors'],
  ['get', '/plans'],
  ['get', '/me/subscription'],
  ['get', '/me/support'],
  ['post', '/me/devices'],
  ['delete', '/me/devices/x'],
  ['get', '/me/notification-prefs'],
  ['patch', '/me/notification-prefs'],
];

describe('Límites por IP (e2e)', () => {
  let app: INestApplication;

  // Sin sesión ni cuerpo: el limitador corre antes que la autenticación y la
  // validación, así que cuenta igual y no se escribe nada en la base.
  const pedir = async (metodo: Metodo, ruta: string, veces: number) => {
    const http = request(app.getHttpServer() as Parameters<typeof request>[0]);
    const respuestas: request.Response[] = [];
    for (let i = 0; i < veces; i++) {
      respuestas.push(await http[metodo](`/api/v1${ruta}`));
    }
    return respuestas;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    // Escucha UNA vez y atado a 127.0.0.1, no app.init(): ver test/setup-env.ts.
    await app.listen(0, '127.0.0.1');
  });

  afterAll(() => app.close());

  it.each(SENSIBLES)('%s %s corta al sexto intento', async (metodo, ruta) => {
    const r = await pedir(metodo, ruta, 6);
    expect(r.slice(0, 5).map((x) => x.status)).not.toContain(429);
    expect(r[5].status).toBe(429);
    expect((r[5].body as { error: string }).error).toBe('TOO_MANY_REQUESTS');
  });

  // Al volver la conexión, la app envía seguidas todas las escrituras
  // pendientes: con el estricto se quedaba a medias en la sexta.
  it.each(NORMALES)('%s %s solo tiene el general', async (metodo, ruta) => {
    const r = await pedir(metodo, ruta, 7);
    const estados = r.map((x) => x.status);
    expect(estados).not.toContain(429);
    expect(estados).not.toContain(404);
    expect(r[0].headers['x-ratelimit-limit']).toBe('100');
    expect(r[0].headers['x-ratelimit-limit-auth']).toBeUndefined();
  });

  it('el general corta a las 100', async () => {
    // Las 7 del caso de arriba cuentan en la misma ventana.
    const r = await pedir('get', '/colors', 101);
    expect(r[0].status).not.toBe(429);
    expect(r[100].status).toBe(429);
  });
});
