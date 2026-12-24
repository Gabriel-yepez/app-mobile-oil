// Las monedas en que el usuario puede preferir ver los precios. Las comparten
// el registro y Editar perfil: con una copia en cada pantalla, un cambio de
// texto en una dejaría a la otra nombrando distinto la misma opción.
import type { ApiUser } from '../api/controllers/auth.controller';

export type Moneda = ApiUser['currency'];

// El usuario elige en su idioma; la API recibe el código. Sin este mapa, la
// pantalla mandaría "Dólares y bolívares" y el backend lo rechazaría.
const MONEDAS: { etiqueta: string; valor: Moneda }[] = [
  { etiqueta: 'Dólares y bolívares', valor: 'BOTH' },
  { etiqueta: 'Solo dólares (USD)', valor: 'USD' },
  { etiqueta: 'Solo bolívares (Bs.)', valor: 'BS' },
];

export const ETIQUETAS_MONEDA = MONEDAS.map((m) => m.etiqueta);

export const etiquetaDeMoneda = (valor: Moneda): string | undefined =>
  MONEDAS.find((m) => m.valor === valor)?.etiqueta;

export const monedaDeEtiqueta = (etiqueta: string): Moneda =>
  MONEDAS.find((m) => m.etiqueta === etiqueta)?.valor ?? 'BOTH';
