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
import { guardarDueno } from '../data/local/store';
import { limpiarDatosDeCuenta, prepararCuenta } from './limpiarCuenta';

type Estado = 'loading' | 'authed' | 'guest';

type AuthStore = {
  user: ApiUser | null;
  /** `loading` mientras se lee el almacenamiento seguro. La navegación espera
   *  a que salga de aquí para no mostrarle el Login a quien ya tiene sesión. */
  status: Estado;
  /** Si el servidor ya dio por buena la sesión desde que abrió la app. Con
   *  `authed` y esto en false se está mostrando lo guardado en el teléfono:
   *  lo que necesite red espera a que cambie. */
  confirmada: boolean;
  /** La cerró el servidor y no el usuario: la app lo lleva al Login y se lo
   *  dice. Vuelve a false al entrar. */
  caducada: boolean;
  /** Mensaje del backend, listo para pintar en el formulario. */
  error: string | null;
  /** Abre con la sesión guardada, sin esperar a la red, y la confirma. */
  bootstrap: () => Promise<void>;
  /** Pregunta al servidor si la sesión sigue viva. Se repite mientras no se
   *  consiga (App.tsx). No lanza. */
  confirmar: () => Promise<void>;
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

export const useAuth = create<AuthStore>((set, get) => ({
  user: null,
  status: 'loading',
  confirmada: false,
  caducada: false,
  error: null,

  bootstrap: async () => {
    const tokens = await tokenStorage.get();
    if (!tokens) {
      set({ status: 'guest', user: null });
      return;
    }

    const guardado = await tokenStorage.getUser();
    if (guardado) set({ user: guardado, status: 'authed', confirmada: false });

    await get().confirmar();
  },

  confirmar: async () => {
    const antes = get().user;
    // Mientras viajaba la pregunta el usuario pudo salir, entrar con otra
    // cuenta o editar su perfil: en los tres casos esta respuesta ya es vieja.
    const yaEsVieja = () => get().user !== antes || get().status === 'guest';

    try {
      // Tener el token guardado no basta: pudo revocarse desde otro
      // dispositivo. Solo /me confirma que la sesión sigue viva.
      const { user } = await authController.me();
      if (yaEsVieja()) return;
      set({ user, status: 'authed', confirmada: true, error: null });
      await tokenStorage.saveUser(user);
      await guardarDueno(user.id);
    } catch (e) {
      if (yaEsVieja()) return;
      // Los tokens SOLO se borran si el servidor dijo que no valen. Ante un
      // fallo de red o un timeout no sabemos nada del token: borrarlo echaría
      // de su cuenta a quien abrió la app sin cobertura, con una credencial
      // que seguía siendo buena.
      const loRechazoElServidor =
        e instanceof ApiError && (e.status === 401 || e.status === 403);
      if (loRechazoElServidor) {
        await tokenStorage.clear();
        cerrarPorCaducidad();
      } else if (!antes) {
        // Sin perfil guardado no hay cuenta que mostrar. Los tokens quedan, y
        // el próximo arranque con conexión entra solo.
        set({ status: 'guest' });
      }
    }
  },

  signIn: async (email, password) => {
    set({ error: null });
    try {
      const { user, accessToken, refreshToken } = await authController.login(email, password);
      await prepararCuenta(user.id);
      await tokenStorage.save({ accessToken, refreshToken });
      set({ user, status: 'authed', confirmada: true, caducada: false });
      await tokenStorage.saveUser(user);
    } catch (e) {
      set({ status: 'guest', error: mensajeDe(e) });
      throw e;
    }
  },

  signUp: async (input) => {
    set({ error: null });
    try {
      const { user, accessToken, refreshToken } = await authController.register(input);
      await prepararCuenta(user.id);
      await tokenStorage.save({ accessToken, refreshToken });
      set({ user, status: 'authed', confirmada: true, caducada: false });
      await tokenStorage.saveUser(user);
    } catch (e) {
      set({ status: 'guest', error: mensajeDe(e) });
      throw e;
    }
  },

  updateProfile: async (patch) => {
    const { user, message } = await authController.updateMe(patch);
    set({ user, confirmada: true, error: null });
    await tokenStorage.saveUser(user);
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
    set({ user: null, status: 'guest', confirmada: false, error: null });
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
    set({ user: null, status: 'guest', confirmada: false, error: null });
  },
}));

/** La sesión murió sin que el usuario la cerrara. Los datos del teléfono se
 *  quedan: la cola de escrituras espera a que vuelva a entrar. Si entra otro,
 *  `prepararCuenta` los borra. */
function cerrarPorCaducidad(): void {
  useAuth.setState({ user: null, status: 'guest', confirmada: false, caducada: true });
}

// Si el servidor rechaza el refresco en cualquier petición, la sesión cae sola
// y App.tsx lleva al Login: no hace falta que cada pantalla lo compruebe.
ApiClient.setOnSessionExpired(cerrarPorCaducidad);
