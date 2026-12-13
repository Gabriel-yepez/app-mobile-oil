# Eliminar cuenta Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el usuario borre su cuenta desde la app, de forma inmediata e irreversible, confirmando con su contraseña, y que el teléfono quede sin datos de esa cuenta (también al cerrar sesión).

**Architecture:** `DELETE /auth/me` en `AuthController` → `AuthService.deleteAccount` verifica la contraseña, borra el `User` (la cascada de Prisma se lleva el resto) y manda un correo best-effort. En la app, una pantalla nueva llama a `useAuth.deleteAccount`; ese método y `signOut` comparten `limpiarDatosDeCuenta()`, que vacía almacenamiento local y stores en memoria.

**Tech Stack:** NestJS + Prisma 7 + class-validator (backend, pnpm); Expo SDK 56 + Zustand + Tamagui + Jest (app, npm).

**Spec:** `backend-oil-app/docs/superpowers/specs/2026-12-13-eliminar-cuenta-design.md`

## Global Constraints

- Borrado inmediato e irreversible; sin soft delete ni período de gracia.
- Contraseña incorrecta → 401 `INVALID_CREDENTIALS`; no se borra nada.
- La ruta usa el limitador estricto `auth` (NO lleva `@SkipThrottle({ auth: true })`).
- El correo «cuenta eliminada» es best-effort: su fallo se loguea y no cambia la respuesta (204).
- Brand y Shop aportados sobreviven al borrado.
- La app no encola el borrado: sin red muestra error y no toca nada local.
- Al limpiar, se conservan tema (`themePref`), layout del inicio (`homeLayout`), `permissionAskedAt` de `notifPrefs`, la tasa BCV y los catálogos comunes cacheados (marcas, talleres, colores).
- Copy en es-VE con tuteo, como el resto de la app. Correos sin datos escritos por el usuario (igual que `password-reset.mails.ts`).

## Review Focus

1. Contraseña incorrecta en la app: se queda en la pantalla, muestra «La contraseña no es correcta.» y no borra nada local. → test en Task 5.
2. Sin red al confirmar: error visible, sesión y datos locales intactos. → test en Task 5.
3. Usuario con escrituras offline pendientes que borra la cuenta o cierra sesión: la cola desaparece y el siguiente usuario del teléfono no la hereda. → test en Task 4.
4. El correo falla (SMTP caído): la cuenta igual se borra y responde 204. → test en Task 2.
5. Doble toque en «Eliminar»: una sola petición (botón deshabilitado mientras corre). → Task 6, verificación manual.

---

### Task 1: `UserRepository.delete`

**Files:**
- Modify: `backend-oil-app/src/modules/users/domain/user.repository.ts`
- Modify: `backend-oil-app/src/modules/users/testing/in-memory-user.repository.ts`
- Modify: `backend-oil-app/src/infra/prisma/prisma-user.repository.ts`
- Test: `backend-oil-app/test/prisma-user.repository.e2e-spec.ts`

**Interfaces:**
- Produces: `UserRepository.delete(id: string): Promise<void>` — borra el usuario; la cascada se lleva sus filas dependientes.

- [ ] **Step 1: Test e2e del repositorio Prisma** — `it('delete borra al usuario y en cascada sus vehículos, refresh tokens y suscripción')`: crea usuario con un vehículo, un `RefreshToken` y una `Subscription` vía `prisma`; llama `repo.delete(id)`; espera `findById(id)` → `null` y `prisma.vehicle.count({ where: { userId } })`, `prisma.refreshToken.count(...)`, `prisma.subscription.count(...)` → `0`.
- [ ] **Step 2:** `pnpm test:e2e -- prisma-user.repository` → FAIL (`repo.delete is not a function`).
- [ ] **Step 3:** Añadir `delete` al puerto, a `PrismaUserRepository` (`prisma.user.delete({ where: { id } })`) y a `InMemoryUserRepository`.
- [ ] **Step 4:** `pnpm test:e2e -- prisma-user.repository` → PASS.
- [ ] **Step 5: Commit** `feat(backend): borrar usuario en el repositorio`

### Task 2: `AuthService.deleteAccount` + correo

**Files:**
- Create: `backend-oil-app/src/modules/auth/account.mails.ts`
- Modify: `backend-oil-app/src/modules/auth/auth.service.ts`
- Test: `backend-oil-app/src/modules/auth/auth.service.spec.ts`

**Interfaces:**
- Consumes: `UserRepository.delete` (Task 1); `MAIL_SENDER` / `MailSender.enviar(correo: Correo)`; `FakeMailSender` de `src/modules/mail/testing/fake-mail.sender.ts`.
- Produces: `AuthService.deleteAccount(user: User, password: string): Promise<void>`; `correoCuentaEliminada(para: string): Correo`.

- [ ] **Step 1: Tests** en `describe('deleteAccount')` (el constructor gana un 4.º argumento `mail`; actualizar el `beforeEach`):
  - `'con la contraseña correcta borra al usuario'` → `users.findById(id)` resuelve `null`.
  - `'con la contraseña incorrecta lanza INVALID_CREDENTIALS y no borra'` → rechaza con `{ code: 'INVALID_CREDENTIALS' }` (mismo matcher que usa el spec para login) y `findById` sigue devolviendo al usuario.
  - `'manda el correo de cuenta eliminada al correo del usuario'` → el fake registró un correo con `para === 'luis@correo.com'` y asunto `'Tu cuenta de Ruédalo fue eliminada'`.
  - `'si el correo falla, la cuenta igual queda borrada'` → `mail.enviar` rechaza; `deleteAccount` resuelve y `findById` → `null`.
- [ ] **Step 2:** `pnpm test -- auth.service` → FAIL.
- [ ] **Step 3:** Implementar. Inyectar `@Inject(MAIL_SENDER) private readonly mail: MailSender`. Orden: `hasher.verify(user.passwordHash, password)` → si falla `throw Errors.invalidCredentials()` → `users.delete(user.id)` → `this.mail.enviar(correoCuentaEliminada(user.email)).catch(...)` con `Logger.warn` (mismo patrón que `password-reset.service.ts:168`), sin `await` del envío. El correo: asunto `'Tu cuenta de Ruédalo fue eliminada'`; texto: que la cuenta y todos sus datos (vehículos e historial) se borraron y no se pueden recuperar; si no fue él, que alguien usó su sesión con su contraseña y conviene cambiarla en otros servicios donde la repita.
- [ ] **Step 4:** `pnpm test -- auth.service` → PASS.
- [ ] **Step 5: Commit** `feat(backend): servicio para eliminar la cuenta`

### Task 3: `DELETE /auth/me`

**Files:**
- Create: `backend-oil-app/src/modules/auth/dto/delete-account.dto.ts`
- Modify: `backend-oil-app/src/modules/auth/auth.controller.ts`
- Test: `backend-oil-app/test/auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `AuthService.deleteAccount` (Task 2).
- Produces: `DELETE /api/v1/auth/me`, cuerpo `{ password: string }` → 204 | 401 `INVALID_CREDENTIALS` | 400 `VALIDATION_ERROR`.

- [ ] **Step 1: Tests e2e** en `describe('DELETE /auth/me')`:
  - `'con la contraseña correcta responde 204 y el token deja de servir'` → 204; luego `GET /auth/me` con el mismo access → 401 `ACCOUNT_NOT_FOUND`; `prisma.user.count({ where: { email } })` → 0.
  - `'una marca aportada sobrevive a la cuenta'` → `POST /brands` antes de borrar; después la fila `Brand` sigue existiendo.
  - `'con la contraseña incorrecta responde 401 INVALID_CREDENTIALS y la cuenta sigue'`.
  - `'sin password responde 400'`.
  - `'sin token responde 401'`.
- [ ] **Step 2:** `pnpm test:e2e -- auth.e2e` → FAIL (404).
- [ ] **Step 3:** `DeleteAccountDto` con `password!: string`, `@IsString() @Length(1, 72)` y `@ApiProperty`. En el controlador: `@UseGuards(JwtAuthGuard) @HttpCode(HttpStatus.NO_CONTENT) @Delete('me') deleteMe(@CurrentUser() user: User, @Body() dto: DeleteAccountDto)`, sin `@SkipThrottle`. Swagger con el mismo estilo que `me`/`logout` (`@ApiOperation`, `@ApiBearerAuth('access-token')`, `@ApiNoContentResponse`, `@ApiErrorResponse` 401/400/429), explicando que es irreversible y qué sobrevive.
- [ ] **Step 4:** `pnpm test:e2e -- auth.e2e` → PASS; `pnpm lint` y `pnpm build` sin errores.
- [ ] **Step 5: Commit** `feat(backend): DELETE /auth/me para eliminar la cuenta`

### Task 4: Limpieza local al cerrar sesión

**Files:**
- Modify: `app-mobile/src/data/local/store.ts`
- Modify: `app-mobile/src/store/useVehicles.ts`, `useBrands.ts`, `useShops.ts`
- Create: `app-mobile/src/store/limpiarCuenta.ts`
- Modify: `app-mobile/src/store/auth.ts` (`signOut`)
- Test: `app-mobile/src/data/local/__tests__/store.test.ts`, `app-mobile/src/store/__tests__/limpiarCuenta.test.ts`, `app-mobile/src/store/__tests__/auth.test.ts`

**Interfaces:**
- Produces:
  - `borrarDatosDeCuenta(): Promise<void>` en `data/local/store.ts` — borra `ruedalo:flota`, `ruedalo:cola`, `ruedalo:cola-marcas`, `ruedalo:cola-talleres` y toda clave que empiece con `ruedalo:estado:` (vía `AsyncStorage.getAllKeys()` + `multiRemove`). No toca `ruedalo:marcas`, `ruedalo:talleres`, `ruedalo:colores`.
  - `vaciar(): void` en `useVehicles` (`vehicles: []`, `cola: []`, `rechazos: {}`, `activeVehicleId: null`), `useBrands` y `useShops` (`cola: []`, `pendientes` vacíos; los catálogos se quedan).
  - `limpiarDatosDeCuenta(): Promise<void>` en `store/limpiarCuenta.ts` — llama los tres `vaciar()`, `useSuscripcion.getState().limpiar()` y `borrarDatosDeCuenta()`.

- [ ] **Step 1: Tests**
  - store: `'borrarDatosDeCuenta borra flota, colas y estados pero conserva los catálogos'`.
  - limpiarCuenta: `'vacía flota, colas y suscripción'` → tras sembrar `useVehicles`, `useBrands`, `useShops` y `useSuscripcion` con datos, sus estados quedan vacíos y `leerFlota()` / `leerCola()` devuelven `[]`.
  - auth: `'signOut vacía los datos de la cuenta'` → con `jest.mock('../limpiarCuenta')`, espera `limpiarDatosDeCuenta` llamado una vez, después de `tokenStorage.clear`.
- [ ] **Step 2:** `npx jest src/data/local src/store` → FAIL.
- [ ] **Step 3:** Implementar. `signOut` llama `await limpiarDatosDeCuenta()` justo después de `tokenStorage.clear()`.
- [ ] **Step 4:** `npx jest src/data/local src/store` → PASS.
- [ ] **Step 5: Commit** `fix(app): cerrar sesion vacia la flota y las colas locales`

### Task 5: `useAuth.deleteAccount`

**Files:**
- Modify: `app-mobile/src/api/controllers/auth.controller.ts`
- Modify: `app-mobile/src/store/auth.ts`
- Test: `app-mobile/src/store/__tests__/auth.test.ts`

**Interfaces:**
- Consumes: `limpiarDatosDeCuenta` (Task 4); `darDeBajaDispositivo` de `notifications/push.ts`.
- Produces: `authController.deleteMe(password: string): Promise<void>` (`this.del<void>('/me', { auth: true, body: { password } })`); `useAuth.deleteAccount(password: string): Promise<void>` — lanza el `ApiError` (o error de red) sin tocar nada local si la llamada falla.

- [ ] **Step 1: Tests**
  - `'deleteAccount borra en el servidor, limpia y queda guest'` → `api.deleteMe` llamado con la contraseña; `storage.clear` y `limpiarDatosDeCuenta` llamados; `status === 'guest'`, `user === null`.
  - `'deleteAccount con contraseña incorrecta lanza y no limpia nada'` → `api.deleteMe` rechaza `new ApiError(401, 'INVALID_CREDENTIALS', '...')`; la promesa rechaza con ese error; `storage.clear` y `limpiarDatosDeCuenta` NO llamados; `status` sigue `'authed'`.
  - `'deleteAccount sin red lanza y no limpia nada'` → rechaza con `new Error('Network Error')`; mismas aserciones.
- [ ] **Step 2:** `npx jest src/store/__tests__/auth.test.ts` → FAIL.
- [ ] **Step 3:** Implementar: `await darDeBajaDispositivo()` **antes** de borrar (necesita la sesión viva y es silenciosa), luego `await authController.deleteMe(password)`; si resuelve: `tokenStorage.clear()`, `limpiarDatosDeCuenta()`, `set({ user: null, status: 'guest', error: null })`.
- [ ] **Step 4:** `npx jest src/store/__tests__/auth.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(app): eliminar la cuenta desde el store de sesion`

### Task 6: Pantalla Eliminar cuenta

**Files:**
- Create: `app-mobile/src/screens/DeleteAccountScreen.tsx`
- Modify: `app-mobile/src/navigation/types.ts` (`DeleteAccount: undefined`), `app-mobile/src/navigation/index.tsx`
- Modify: `app-mobile/src/screens/SecuritySettingsScreen.tsx` (`onPress` de «Eliminar cuenta» → `navigation.navigate('DeleteAccount')`)

**Interfaces:**
- Consumes: `useAuth.deleteAccount` (Task 5); `toast`, `textoDeError`, `ApiError`; componentes de `ui`, `primitives`, `Icon` como en `SecuritySettingsScreen` y `ForgotPasswordScreen`.

- [ ] **Step 1:** Pantalla con cabecera igual a Seguridad (chevron atrás + título «Eliminar cuenta»). Texto: se borran para siempre tus vehículos, tu historial de cambios y tu plan; no se puede deshacer; si quieres conservar el historial, expórtalo antes a PDF desde Historial. Campo de contraseña (`secureTextEntry`, mismo input que Login). Botón rojo «Eliminar mi cuenta», deshabilitado si la contraseña está vacía o mientras corre la petición (texto «Eliminando…»).
- [ ] **Step 2:** Al tocar el botón: `Alert.alert` de confirmación final («¿Eliminar tu cuenta?», «Esta acción no se puede deshacer.», Cancelar / Eliminar con `style: 'destructive'`). Si confirma: `await deleteAccount(password)`; éxito → `navigation.reset({ index: 0, routes: [{ name: 'Login' }] })` y `toast` «Tu cuenta fue eliminada». Error `ApiError` con `code === 'INVALID_CREDENTIALS'` → error en el campo «La contraseña no es correcta.»; otro error → `toast` con `textoDeError(e)`.
- [ ] **Step 3:** `npx tsc --noEmit` y `npx jest` → sin errores.
- [ ] **Step 4: Verificación manual** en simulador con backend local: contraseña mala (mensaje, sigue dentro), doble toque (una sola petición en el log del backend), contraseña buena (vuelve a Login, toast, correo en Mailpit `localhost:8025`, login con esa cuenta → error).
- [ ] **Step 5: Commit** `feat(app): pantalla para eliminar la cuenta`

### Task 7: Verificación final y README

- [ ] Backend: `pnpm lint && pnpm test && pnpm test:e2e && pnpm build` → todo verde.
- [ ] App: `npx tsc --noEmit && npx jest` → todo verde.
- [ ] `app-mobile/README.md`: corregir «Pendiente» (la integración con backend ya está hecha) y la sección Backend (la URL sale de `EXPO_PUBLIC_API_URL`, no de `app.json`).
- [ ] Commit `docs(app): README al dia con el backend`
