// Puente con el módulo nativo `modules/resguardo`: tapa la app en el selector
// de apps y da un reloj que no depende de la hora del teléfono.
//
// Es opcional a propósito: un build anterior al módulo sigue abriendo.
import { requireOptionalNativeModule } from 'expo';
import { processColor } from 'react-native';
import type { ColorValue } from 'react-native';

type Resguardo = {
  tiempoEncendido(): number;
  ocultar(color: ReturnType<typeof processColor> | null): Promise<void>;
  destapar(): Promise<void>;
  dialogoDelSistema(abierto: boolean): Promise<void>;
};

const nativo = requireOptionalNativeModule<Resguardo>('Resguardo');

/** Milisegundos desde que se encendió el teléfono, o null si no se sabe. */
export function tiempoEncendido(): number | null {
  try {
    return nativo?.tiempoEncendido() ?? null;
  } catch {
    return null;
  }
}

/** Con un color, la app se tapa con él al salir. Con null, deja de taparse. */
export async function ocultarVistaPrevia(color: ColorValue | null): Promise<void> {
  await nativo?.ocultar(color === null ? null : processColor(color)).catch(() => {});
}

/** Quita la tapa. Se llama al volver, cuando ya se decidió si bloquear. */
export async function destapar(): Promise<void> {
  await nativo?.destapar().catch(() => {});
}

/** Mientras corre `tarea` hay un diálogo del sistema abierto: que iOS saque a
 *  la app de "activa" por eso no cuenta como que el usuario se fue. */
export async function conDialogoDelSistema<T>(tarea: () => Promise<T>): Promise<T> {
  await nativo?.dialogoDelSistema(true).catch(() => {});
  try {
    return await tarea();
  } finally {
    await nativo?.dialogoDelSistema(false).catch(() => {});
  }
}
