// Olvidar la cuenta en este teléfono: lo que se hace al cerrar sesión y al
// eliminarla.
//
// El almacenamiento local no está separado por usuario. Sin esto, el próximo
// que entre vería la flota del anterior y su sesión drenaría la cola de
// escrituras de otra cuenta.
//
// Se queda lo que es del teléfono y no de la cuenta: tema, layout del inicio,
// si ya se pidió el permiso de notificaciones, la tasa BCV y los catálogos.
import { borrarDatosDeCuenta, guardarDueno, leerDueno } from '../data/local/store';
import { useBloqueo } from './bloqueo';
import { useBrands } from './useBrands';
import { useShops } from './useShops';
import { useSuscripcion } from './suscripcion';
import { useVehicles } from './useVehicles';

export async function limpiarDatosDeCuenta(): Promise<void> {
  useVehicles.getState().vaciar();
  useBrands.getState().vaciar();
  useShops.getState().vaciar();
  useSuscripcion.getState().limpiar();
  // Lo activó quien se va: el próximo decide si lo quiere.
  useBloqueo.getState().olvidar();
  await borrarDatosDeCuenta();
}

/**
 * Deja el teléfono listo para la cuenta que entra. Una sesión que caduca no
 * borra nada, para que su dueño recupere lo que no llegó a enviar; si quien
 * entra es otro, o no se sabe de quién era, se borra.
 *
 * Va antes de guardar los tokens nuevos: con ellos puestos, una cola ajena
 * podría salir con esta sesión.
 */
export async function prepararCuenta(userId: string): Promise<void> {
  if ((await leerDueno()) !== userId) await limpiarDatosDeCuenta();
  await guardarDueno(userId);
}
