// Face ID / huella, reducido a lo que la app necesita saber.
import * as LocalAuthentication from 'expo-local-authentication';
import { conDialogoDelSistema } from './resguardo';

export type ResultadoBiometria =
  | 'ok'
  /** Falló, o el usuario canceló: puede volver a intentarlo. */
  | 'no'
  /** Este teléfono no tiene con qué comprobarlo. */
  | 'sin-configurar';

const SIN_CONFIGURAR = new Set(['not_enrolled', 'not_available', 'passcode_not_set']);

/** Con `soloBiometria`, sin el código del teléfono como respaldo. */
export async function pedirBiometria(
  motivo: string,
  { soloBiometria = false }: { soloBiometria?: boolean } = {},
): Promise<ResultadoBiometria> {
  try {
    const r = await conDialogoDelSistema(() =>
      LocalAuthentication.authenticateAsync({
        promptMessage: motivo,
        cancelLabel: 'Cancelar',
        fallbackLabel: soloBiometria ? '' : 'Usar código',
        disableDeviceFallback: soloBiometria,
      }),
    );
    if (r.success) return 'ok';
    return SIN_CONFIGURAR.has(r.error) ? 'sin-configurar' : 'no';
  } catch {
    // Un fallo del módulo nativo nunca puede contar como identidad comprobada.
    return 'no';
  }
}

export async function hayBiometria(): Promise<boolean> {
  try {
    return (
      (await LocalAuthentication.hasHardwareAsync()) &&
      (await LocalAuthentication.isEnrolledAsync())
    );
  } catch {
    return false;
  }
}
