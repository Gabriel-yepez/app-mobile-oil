import { enLinea, precioEn } from '../precio';

describe('precioEn', () => {
  it('solo dólares no convierte aunque haya tasa', () => {
    const p = precioEn(32, 'USD', 100);
    expect(p).toEqual({ principal: '$32,00', detalle: 'USD', convertido: false });
    expect(enLinea(p)).toBe('$32,00 USD');
  });

  it('solo bolívares no enseña dólares', () => {
    const p = precioEn(32, 'BS', 100);
    expect(p).toEqual({ principal: 'Bs.S 3.200', detalle: null, convertido: true });
    expect(enLinea(p)).toBe('Bs.S 3.200');
  });

  it('ambas pone los dólares primero y la conversión al lado', () => {
    const p = precioEn(32, 'BOTH', 100);
    expect(p).toEqual({ principal: '$32,00', detalle: '≈ Bs.S 3.200', convertido: true });
    expect(enLinea(p)).toBe('$32,00 ≈ Bs.S 3.200');
  });

  it.each(['BS', 'BOTH'] as const)('%s sin tasa cae a dólares', (moneda) => {
    expect(precioEn(32, moneda, null)).toEqual({
      principal: '$32,00', detalle: 'USD', convertido: false,
    });
  });
});
