// El formulario de un cambio de aceite ↔ lo que guarda el backend.
import type { ApiOilChange } from '../api/controllers/vehicles.controller';
import type { NewOilChangeInput } from '../data/types';

export type FormCambio = {
  nombre: string;
  viscosidad: string;
  tipo: string;
  km: string;
  intervalKm: number;
  intervalMonths: number;
  /** ISO. */
  fecha: string;
  costo: string;
  taller: string;
};

/** El tipo es texto libre, pero el backend guarda además si es sintético.
 *  "Semi-sintético" y "semi synthetic" no cuentan: no son sintético pleno. */
const esSintetico = (tipo: string) => {
  const t = tipo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return /sint|synth/.test(t) && !/semi/.test(t);
};

export function inputDe(f: FormCambio): NewOilChangeInput {
  // El backend lo guarda en dos columnas; se parte en el primer espacio y el
  // resto puede quedar vacío ("Castrol").
  const [brand, ...tagParts] = f.nombre.trim().replace(/\s+/g, ' ').split(' ');
  const tipo = f.tipo.trim();
  return {
    changedAt: f.fecha,
    km: parseInt(f.km, 10) || 0,
    intervalKm: f.intervalKm,
    intervalMonths: f.intervalMonths,
    oilBrand: brand.slice(0, 40),
    oilTag: tagParts.join(' ').slice(0, 40),
    oilViscosity: f.viscosidad.trim(),
    oilSynthetic: esSintetico(tipo),
    oilType: tipo || null,
    shop: f.taller || null,
    costUsd: parseFloat(f.costo.replace(',', '.')) || 0,
  };
}

export const formDe = (c: ApiOilChange): FormCambio => ({
  nombre: `${c.oilBrand} ${c.oilTag}`.trim(),
  viscosidad: c.oilViscosity,
  tipo: c.oilType ?? '',
  km: String(c.km),
  intervalKm: c.intervalKm,
  intervalMonths: c.intervalMonths,
  fecha: c.changedAt,
  costo: c.costUsd === null ? '' : c.costUsd.toFixed(2),
  taller: c.shop ?? '',
});

/**
 * Solo lo que el usuario cambió.
 *
 * Se compara contra el original pasado por el MISMO formulario, no contra el
 * original a secas: un cambio viejo sin tipo pero marcado sintético, o uno sin
 * costo, saldría "modificado" sin que nadie lo tocara.
 */
export function parcheDe(
  original: ApiOilChange,
  form: FormCambio,
): Partial<NewOilChangeInput> {
  const antes = inputDe(formDe(original));
  return Object.fromEntries(
    Object.entries(inputDe(form)).filter(
      ([k, v]) => v !== antes[k as keyof NewOilChangeInput],
    ),
  );
}
