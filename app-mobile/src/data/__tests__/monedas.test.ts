import { ETIQUETAS_MONEDA, etiquetaDeMoneda, monedaDeEtiqueta } from '../monedas';

describe('monedas', () => {
  // Son los tres códigos que acepta el backend: si uno se queda sin etiqueta,
  // el selector aparece vacío para quien lo tenga guardado.
  it.each(['BOTH', 'USD', 'BS'] as const)('%s va a su etiqueta y vuelve', (valor) => {
    const etiqueta = etiquetaDeMoneda(valor);

    expect(ETIQUETAS_MONEDA).toContain(etiqueta);
    expect(monedaDeEtiqueta(etiqueta!)).toBe(valor);
  });

  it('una etiqueta desconocida cae en ambas monedas', () => {
    expect(monedaDeEtiqueta('Euros')).toBe('BOTH');
  });
});
