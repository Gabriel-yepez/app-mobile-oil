// Sesión real. Distinto de `session.ts`, que solo recuerda el correo del
// "Recordarme" y sigue siendo una comodidad de UI, no una credencial.
import { create } from 'zustand';
import { darDeBajaDispositivo } from '../notifications/push';
import { ApiClient, ApiError } from '../api/base';
import {
  authController,
  type ApiUser,
  type RegisterInput,
  type UpdateProfileInput,
} from '../api/controllers/auth.controller';
import { tokenStorage } from '../api/tokens';
import { limpiarDatosDeCuenta } from './limpiarCuenta';

type Estado = 'loading' | 'authed' | 'guest';

type AuthStore = {
  user: ApiUser | null;
  /** `loading` mientras se lee el almacenamiento seguro. La navegación espera
   *  a que salga de aquí para no mostrarle el Login a quien ya tiene sesión. */
  status: Estado;
  /** Mensaje del backend, listo para pintar en el formulario. */
  error: string | null;
  bootstrap: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: RegisterInput) => Promise<void>;
  signOut: () => Promise<void>;
  /**
   * Elimina la cuenta en el servidor y, solo si eso salió bien, olvida todo
   * en el teléfono. No atrapa el error: con la contraseña mal o sin red la
   * cuenta sigue existiendo, y la pantalla tiene que decirlo y quedarse.
   */
  deleteAccount: (password: string) => Promise<void>;
  /**
   * Guarda el perfil contra el backend y devuelve el mensaje del servidor,
   * que es lo que la pantalla enseña en el toast.
   *
   * Vive acá y no en `useStore` porque el usuario autenticado es ESTE store:
   * al dejar el `user` del servidor, el perfil de `useStore` se actualiza solo
   * por el efecto de App.tsx, con los valores ya normalizados por el backend
   * ("caracas" vuelve como "Caracas"). Si la pantalla escribiera el perfil
   * local por su cuenta, se vería el texto sin normalizar hasta el próximo
   * arranque.
   *
   * No atrapa el error: la pantalla necesita saber que falló para quedarse
   * abierta con lo que el usuario escribió.
   */
  updateProfile: (patch: UpdateProfileInput) => Promise<string>;
};

const mensajeDe = (e: unknown): string =>
  e instanceof ApiError ? e.message : 'No pudimos conectar. Revisa tu conexión.';

export const useAuth = create<AuthStore>((set) => ({
  user: null,
  status: 'loading',
  error: null,

  bootstrap: async () => {
    const tokens = await tokenStorage.get();
    if (!tokens) {
      set({ status: 'guest', user: null });
      return;
    }

    try {
      // Tener el token guardado no basta: pudo revocarse desde otro
      // dispositivo. Solo /me confirma que la sesión sigue viva.
      const { user } = await authController.me();
      set({ user, status: 'authed', error: null });
    } catch (e) {
      // Los tokens SOLO se borran si el servidor dijo que no valen. Ante un
      // fallo de red o un timeout no sabemos nada del token: borrarlo echaría
      // de su cuenta a quien abrió la app sin cobertura, con una credencial
      // que seguía siendo buena. Conservándolos, el siguiente arranque con
      // conexión recupera la sesión solo.
      const loRechazoElServidor =
        e instanceof ApiError && (e.status === 401 || e.status === 403);
      if (loRechazoElServidor) await tokenStorage.clear();

      set({ status: 'guest', user: null });
    }
  },

  signIn: async (email, password) => {
    set({ error: null });
    try {
      const { user, accessToken, refreshToken } = await authController.login(email, password);
      await tokenStorage.save({ accessToken, refreshToken });
      set({ user, status: 'authed' });
    } catch (e) {
      set({ status: 'guest', error: mensajeDe(e) });
      throw e;
    }
  },

  signUp: async (input) => {
    set({ error: null });
    try {
      const { user, accessToken, refreshToken } = await authController.register(input);
      await tokenStorage.save({ accessToken, refreshToken });
      set({ user, status: 'authed' });
    } catch (e) {
      set({ status: 'guest', error: mensajeDe(e) });
      throw e;
    }
  },

  updateProfile: async (patch) => {
    const { user, message } = await authController.updateMe(patch);
    set({ user, error: null });
    return message;
  },

  signOut: async () => {
    const tokens = await tokenStorage.get();
    // Antes de borrar las credenciales: la petición va autenticada y sin el
    // access token vivo el servidor la rechazaría. Es silenciosa — ver
    // darDeBajaDispositivo.
    await darDeBajaDispositivo();
    try {
      if (tokens) await authController.logout(tokens.refreshToken);
    } catch {
      // Sin red el servidor no se entera, pero la sesión local se cierra
      // igual: dejar al usuario dentro por falta de internet sería peor.
    }
    await tokenStorage.clear();
    await limpiarDatosDeCuenta();
    set({ user: null, status: 'guest', error: null });
  },

  deleteAccount: async (password) => {
    // Sin darDeBajaDispositivo, a diferencia de signOut: el token push cae en
    // cascada con la cuenta. Darlo de baja ANTES dejaría sin avisos a quien
    // escribió mal la contraseña y sigue teniendo cuenta.
    try {
      await authController.deleteMe(password);
    } catch (e) {
      // ACCOUNT_NOT_FOUND = ya estaba borrada: pasa al reintentar después de
      // un timeout que llegó cuando el servidor ya había borrado. Es lo que se
      // pidió, así que sigue como un 204. Un TIMEOUT o un 5xx, en cambio, NO
      // se dan por borrado: si no lo fue, le mentiríamos al usuario.
      if (!(e instanceof ApiError && e.code === 'ACCOUNT_NOT_FOUND')) throw e;
    }
    // Desde acá la cuenta ya no existe en el servidor: nada puede lanzar ni
    // dejar la sesión abierta. Cada paso corre aunque falle el anterior, y un
    // token que no se pudo borrar igual no sirve (ACCOUNT_NOT_FOUND).
    try {
      await tokenStorage.clear();
    } catch {
      // Ver arriba.
    }
    try {
      await limpiarDatosDeCuenta();
    } catch {
      // Ver arriba.
    }
    set({ user: null, status: 'guest', error: null });
  },
}));

// Si el refresco falla en cualquier petición, la sesión cae sola y la
// navegación reacciona: no hace falta que cada pantalla lo compruebe.
ApiClient.setOnSessionExpired(() =>
  useAuth.setState({ user: null, status: 'guest' }),
);
