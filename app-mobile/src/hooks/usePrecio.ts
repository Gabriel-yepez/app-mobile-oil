// Formatea montos en la moneda preferida del usuario.
//
// Pide la tasa en cada foco porque cambia a diario y el servidor la tiene en
// caché. Lo hace el hook y no cada pantalla: si alguna se lo olvidara, quien
// eligió bolívares vería dólares hasta pasar por otra que sí la cargue.
import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useStore } from '../store/useStore';
import { useTasaBcv } from '../store/tasaBcv';
import { precioEn, type Precio } from '../utils/precio';

export function usePrecio(): (usd: number) => Precio {
  const moneda = useStore((s) => s.profile.currency);
  const bsPerUsd = useTasaBcv((s) => s.tasa?.bsPerUsd ?? null);
  const cargar = useTasaBcv((s) => s.cargar);

  useFocusEffect(
    useCallback(() => {
      if (moneda !== 'USD') void cargar();
    }, [moneda, cargar]),
  );

  return (usd) => precioEn(usd, moneda, bsPerUsd);
}
