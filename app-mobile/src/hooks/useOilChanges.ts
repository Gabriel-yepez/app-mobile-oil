// El historial de un vehículo. Trae la primera página al enfocar y sabe pedir
// la siguiente; `nextCursor` en null es lo que corta la paginación.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  vehiclesController,
  type ApiOilChange,
} from '../api/controllers/vehicles.controller';
import { aplicarPendientes } from '../data/sync/pendientes';
import { useVehicles } from '../store/useVehicles';

export function useOilChanges(vehicleId: string | null, limit = 20) {
  const [items, setItems] = useState<ApiOilChange[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const cola = useVehicles((s) => s.cola);
  const revision = useVehicles((s) => s.revisionHistorial);
  // Lo editado se aplica a la lista y no solo al pintarla: cuando la operación
  // sale de la cola, el valor nuevo sigue ahí hasta que llega el del servidor.
  useEffect(() => {
    setItems((previos) => aplicarPendientes(previos, cola));
  }, [cola]);
  // Una respuesta vieja que llega tarde no puede pisar a la más nueva.
  const pedido = useRef(0);

  const primeraPagina = useCallback(async () => {
    if (!vehicleId) return;
    const n = ++pedido.current;
    setCargando(true);
    try {
      const p = await vehiclesController.historial(vehicleId, { limit });
      if (n !== pedido.current) return;
      setItems(aplicarPendientes(p.items, useVehicles.getState().cola));
      setCursor(p.nextCursor);
    } catch {
      // Sin señal se conserva lo que ya había en pantalla.
    } finally {
      setCargando(false);
    }
  }, [vehicleId, limit]);

  const siguientePagina = useCallback(async () => {
    if (!vehicleId || cursor === null || cargando) return;
    const n = pedido.current;
    setCargando(true);
    try {
      const p = await vehiclesController.historial(vehicleId, {
        cursor,
        limit,
      });
      if (n !== pedido.current) return;
      setItems((previos) =>
        aplicarPendientes([...previos, ...p.items], useVehicles.getState().cola),
      );
      setCursor(p.nextCursor);
    } catch {
      // Ídem: la página que falta se vuelve a pedir al scrollear de nuevo.
    } finally {
      setCargando(false);
    }
  }, [vehicleId, cursor, cargando, limit]);

  useFocusEffect(
    useCallback(() => {
      void primeraPagina();
    }, [primeraPagina, revision]),
  );

  return {
    items,
    cargando,
    hayMas: cursor !== null,
    recargar: primeraPagina,
    siguientePagina,
  };
}
