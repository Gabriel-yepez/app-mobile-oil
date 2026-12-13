# Eliminar cuenta

**Fecha:** 2026-12-13
**Estado:** aprobado
**Alcance:** `backend-oil-app/` + `app-mobile/`

## 1. Qué se construye y por qué

El botón «Eliminar cuenta» de Seguridad existe pero no hace nada, y el backend
no tiene endpoint para borrar. Apple y Google exigen que una app con registro
permita borrar la cuenta desde la app: sin esto no se puede publicar.

De paso se arregla un problema previo que esto deja expuesto: `signOut` borra
los tokens pero no la caché local (flota, cola de escrituras, marcas, talleres),
que no está separada por usuario. Si otra persona entra en el mismo teléfono
vería la flota anterior y su sesión podría mandar escrituras pendientes ajenas.

## 2. Decisiones

| Decisión | Elegido | Razón |
|---|---|---|
| Momento del borrado | Inmediato, irreversible | Lo eligió el usuario. Sin período de gracia, sin datos retenidos |
| Cómo se borra | `prisma.user.delete` y cascada | El schema ya cascadea todo lo del usuario. Brand/Shop aportados sobreviven (`createdBy` sin relación, a propósito) |
| Confirmación | Contraseña actual | Prueba que quien borra es el dueño, no alguien con el teléfono desbloqueado |
| Ruta | `DELETE /auth/me` con `{ password }` | Mismo recurso que `GET/PATCH /auth/me` |
| Limitador | Estricto `auth` | Pedir la contraseña permite adivinarla |
| Correo posterior | «Tu cuenta fue eliminada», best-effort *(decisión de Claude)* | Única constancia que le queda al usuario; avisa si no fue él. Un fallo del correo no revierte ni falla el borrado |
| UI | Pantalla propia, no diálogo | `Alert.prompt` es solo iOS |
| Sin red | Error, no se encola | Un borrado diferido dejaría al usuario creyendo que ya no tiene cuenta |

## 3. Backend

- `DELETE /auth/me`, `JwtAuthGuard`, cuerpo `{ password: string }`.
- Contraseña incorrecta → 401 `INVALID_CREDENTIALS` (mismo código que el login).
- Correcta → borra el `User`, manda el correo sin esperar su éxito, 204.
- Tests unitarios del servicio y un e2e: tras borrar, no quedan filas del
  usuario y su access token responde `ACCOUNT_NOT_FOUND`.

## 4. App

- Pantalla **Eliminar cuenta** desde Seguridad: qué se pierde (vehículos,
  historial, plan), que no se puede deshacer, campo de contraseña, botón rojo.
- Al confirmar: llama al endpoint. Si sale bien, da de baja el token push
  (silencioso), borra tokens, vacía todo lo local y navega a Login con toast.
- `signOut` también vacía caché local, colas y stores en memoria (flota,
  perfil, suscripción). Tema y layout del inicio se conservan: son del
  teléfono, no de la cuenta.

## 5. Fuera de alcance

Período de gracia, exportar datos antes de borrar (ya existe el PDF del
historial), borrar marcas y talleres aportados.

## 6. Queda al criterio de quien implementa

Copy exacto de la pantalla y del correo, siguiendo el tono es-VE del resto de
la app y de `password-reset.mails.ts`.
