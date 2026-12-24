import type { ApiOilChange } from '../../api/controllers/vehicles.controller';
import { formDe, inputDe, parcheDe } from '../cambioAceite';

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

describe('parcheDe', () => {
  it('manda solo lo que cambió', () => {
    const c = cambio('c1');
    expect(parcheDe(c, { ...formDe(c), km: '45000' })).toEqual({ km: 45_000 });
  });

  it.each([
    ['normal', {}],
    ['viejo: sin tipo pero sintético, sin costo ni taller', { oilType: null, costUsd: null, shop: null }],
    ['nombre de una palabra', { oilTag: '' }],
    ['intervalos fuera de los pasos', { intervalKm: 6_000, intervalMonths: 7 }],
  ])('abrir y guardar sin tocar nada no cambia nada (%s)', (_, extra) => {
    const c = cambio('c1', extra);
    expect(parcheDe(c, formDe(c))).toEqual({});
  });

  it('vaciar el tipo lo borra y deja de ser sintético', () => {
    const c = cambio('c1');
    expect(parcheDe(c, { ...formDe(c), tipo: '' })).toEqual({ oilType: null, oilSynthetic: false });
  });
});

describe('inputDe', () => {
  it('parte el nombre y acepta la coma decimal', () => {
    const r = inputDe({ ...formDe(cambio('c1')), nombre: '  Mobil  Super 3000 ', costo: '32,50' });
    expect(r).toMatchObject({ oilBrand: 'Mobil', oilTag: 'Super 3000', costUsd: 32.5 });
  });

  it('semi-sintético no cuenta como sintético', () => {
    expect(inputDe({ ...formDe(cambio('c1')), tipo: 'Semi-sintético' }).oilSynthetic).toBe(false);
  });
});
