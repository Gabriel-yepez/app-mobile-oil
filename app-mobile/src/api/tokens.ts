// Los tokens van a Keychain (iOS) / Keystore (Android), NO a
// `expo-sqlite/kv-store`: ese es almacenamiento plano, y un token sacado de
// ahí es una sesión robada. Es justo lo que advierte el comentario de
// `src/store/session.ts`, que sigue guardando solo el correo del "Recordarme".
import * as SecureStore from 'expo-secure-store';
import type { ApiUser } from './controllers/auth.controller';

const CLAVE = 'ruedalo.tokens';
// Aparte de los tokens: se reescribe con cada cambio de perfil, y un fallo a
// medias no puede llevarse la credencial. Trae cédula y teléfono, de ahí que
// tampoco vaya al almacenamiento plano.
const CLAVE_USUARIO = 'ruedalo.usuario';

export type Tokens = { accessToken: string; refreshToken: string };

export const tokenStorage = {
  /** `null` ante cualquier problema: sin sesión utilizable el usuario entra de
   *  nuevo, que es mucho mejor que dejar la app inarrancable. */
  async get(): Promise<Tokens | null> {
    try {
      const crudo = await SecureStore.getItemAsync(CLAVE);
      if (!crudo) return null;

      const t = JSON.parse(crudo) as Partial<Tokens>;
      // Media sesión no es sesión: con uno solo de los dos no se puede ni
      // pedir /me ni refrescar.
      return t.accessToken && t.refreshToken
        ? { accessToken: t.accessToken, refreshToken: t.refreshToken }
        : null;
    } catch {
      // JSON corrupto, o Keychain inaccesible (dispositivo bloqueado).
      return null;
    }
  },

  async save(tokens: Tokens): Promise<void> {
    await SecureStore.setItemAsync(CLAVE, JSON.stringify(tokens));
  },

  /** El último perfil que mandó el servidor, para abrir la app sin conexión. */
  async getUser(): Promise<ApiUser | null> {
    try {
      const crudo = await SecureStore.getItemAsync(CLAVE_USUARIO);
      return crudo ? (JSON.parse(crudo) as ApiUser) : null;
    } catch {
      return null;
    }
  },

  /** No lanza: es una copia de comodidad, y no poder guardarla no debe
   *  tumbar un inicio de sesión que salió bien. */
  async saveUser(user: ApiUser): Promise<void> {
    try {
      await SecureStore.setItemAsync(CLAVE_USUARIO, JSON.stringify(user));
    } catch {
      // Ver arriba.
    }
  },

  /** Los dos a la vez: si uno falla, el otro se borra igual. */
  async clear(): Promise<void> {
    await Promise.all([
      SecureStore.deleteItemAsync(CLAVE),
      SecureStore.deleteItemAsync(CLAVE_USUARIO),
    ]);
  },
};
