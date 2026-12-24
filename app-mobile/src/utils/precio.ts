// Un monto en la moneda que el usuario eligió en su perfil.
//
// Los costos se guardan siempre en dólares: los bolívares son una conversión a
// la tasa BCV de HOY, no lo que se pagó ese día.
import type { Moneda } from '../data/monedas';
import { fmtBs, fmtUsd } from './format';

export type Precio = {
  principal: string;
  /** Lo que acompaña en chico: la unidad, o la conversión en modo ambas. */
  detalle: string | null;
  /** Si el texto usa la tasa BCV, para saber cuándo tiene sentido enseñarla. */
  convertido: boolean;
};

export const precioEn = (
  usd: number,
  moneda: Moneda,
  /** null mientras no haya llegado ninguna tasa. */
  bsPerUsd: number | null,
): Precio => {
  // Sin tasa se cae a dólares aunque se hayan pedido bolívares: es el dato
  // real, y es mejor que un hueco o un número inventado.
  if (moneda === 'USD' || bsPerUsd === null) {
    return { principal: fmtUsd(usd), detalle: 'USD', convertido: false };
  }
  const bs = fmtBs(usd * bsPerUsd);
  return moneda === 'BS'
    ? { principal: bs, detalle: null, convertido: true }
    : { principal: fmtUsd(usd), detalle: `≈ ${bs}`, convertido: true };
};

/** El mismo precio en una sola línea: "$32,00 USD", "$32,00 ≈ Bs.S 3.200". */
export const enLinea = ({ principal, detalle }: Precio): string =>
  detalle ? `${principal} ${detalle}` : principal;
