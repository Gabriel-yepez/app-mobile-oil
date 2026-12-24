import type { ApiOilChange } from '../../../api/controllers/vehicles.controller';
import { aplicarPendientes } from '../pendientes';
import { encolar } from '../queue';

const cambio = (id: string, extra: Partial<ApiOilChange> = {}): ApiOilChange => ({
  id,
  vehicleId: 'v1',
  changedAt: '2026-06-04T00:00:00.000Z',
  km: 48_000,
  intervalKm: 5_000,
  intervalMonths: 6,
  oilBrand: 'Pennzoil',
  oilTag: 'Platinum',
  oilViscosity: '5W-30',
  oilSynthetic: true,
  oilType: 'Sintético',
  shop: 'El Rápido',
  costUsd: 32,
  resolvedAlert: null,
  ...extra,
});

describe('aplicarPendientes', () => {
  const lista = [cambio('b'), cambio('a', { changedAt: '2026-01-04T00:00:00.000Z', km: 43_000 })];

  it('pone la corrección encima de lo que mandó el servidor', () => {
    const cola = encolar([], { op: 'UPDATE_OIL_CHANGE', id: 'b', payload: { km: 45_000 } });
    expect(aplicarPendientes(lista, cola).map((c) => c.km)).toEqual([45_000, 43_000]);
  });

  it('esconde lo borrado', () => {
    const cola = encolar([], { op: 'DELETE_OIL_CHANGE', id: 'b' });
    expect(aplicarPendientes(lista, cola).map((c) => c.id)).toEqual(['a']);
  });

  it('corregir la fecha lo cambia de lugar', () => {
    const cola = encolar([], {
      op: 'UPDATE_OIL_CHANGE',
      id: 'b',
      payload: { changedAt: '2025-12-01T00:00:00.000Z' },
    });
    expect(aplicarPendientes(lista, cola).map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('sin nada que aplicar devuelve la misma lista', () => {
    const cola = encolar([], { op: 'DELETE_OIL_CHANGE', id: 'otro' });
    expect(aplicarPendientes(lista, cola)).toBe(lista);
  });
});
