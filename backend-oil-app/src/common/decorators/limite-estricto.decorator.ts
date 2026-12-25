import { type ExecutionContext, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

const LIMITE_ESTRICTO = 'limite-estricto';

/**
 * Baja el límite de la ruta a `THROTTLE_AUTH_LIMIT` por minuto y por IP.
 *
 * Obligatorio en toda ruta que verifique una credencial o deje adivinar algo
 * (qué correos existen, qué código se envió). El resto lleva solo el general:
 * se pide y no se hereda, porque heredado frenaba también a los vehículos y
 * los cambios de aceite, que la app envía seguidos al recuperar la conexión.
 *
 * Al usarlo, agrega la ruta a SENSIBLES en `test/limites.e2e-spec.ts`.
 */
export const LimiteEstricto = () => SetMetadata(LIMITE_ESTRICTO, true);

const reflector = new Reflector();

/** Para el `skipIf` del limitador estricto. */
export const sinLimiteEstricto = (ctx: ExecutionContext): boolean =>
  !reflector.getAllAndOverride<boolean | undefined>(LIMITE_ESTRICTO, [
    ctx.getHandler(),
    ctx.getClass(),
  ]);
