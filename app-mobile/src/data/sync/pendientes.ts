// Lo que el usuario corrigió o borró y el servidor todavía no sabe, puesto
// encima del historial que mandó el servidor.
//
// Sin esto, volver de editar mostraría el valor viejo hasta que la cola
// sincronice — y sin señal, para siempre.
import type { ApiOilChange } from '../../api/controllers/vehicles.controller';
import type { QueueEntry } from './queue';

export function aplicarPendientes(
  items: ApiOilChange[],
  cola: QueueEntry[],
): ApiOilChange[] {
  let r = items;
  for (const { op } of cola) {
    if (op.op === 'DELETE_OIL_CHANGE' && r.some((c) => c.id === op.id)) {
      r = r.filter((c) => c.id !== op.id);
    } else if (op.op === 'UPDATE_OIL_CHANGE' && r.some((c) => c.id === op.id)) {
      r = r.map((c) => (c.id === op.id ? { ...c, ...op.payload } : c));
    }
  }
  // Corregir la fecha puede cambiarlo de lugar. Si no se tocó nada se devuelve
  // la misma lista: así un setState con ella no vuelve a renderizar.
  return r === items
    ? items
    : [...r].sort((a, b) => b.changedAt.localeCompare(a.changedAt));
}
