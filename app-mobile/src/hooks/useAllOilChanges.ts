// El historial de TODA la flota, para la pantalla de Historial y el widget de
// recientes.
//
// El endpoint es por vehículo, así que acá se piden en paralelo y se juntan
// ordenados por fecha. Es una llamada por vehículo: aceptable con los topes
// actuales (el plan gratis son 5), pero si el plan Pro trae flotas grandes,
// lo correcto es un endpoint que cruce los vehículos del usuario, no seguir
// sumando peticiones acá.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  vehiclesController,
  type ApiOilChange,
} from '../api/controllers/vehicles.controller';
import { aplicarPendientes } from '../data/sync/pendientes';
import { useVehicles } from '../store/useVehicles';

export function useAllOilChanges(limitPorVehiculo = 20) {
  const vehicles = useVehicles((s) => s.vehicles);
  const [items, setItems] = useState<ApiOilChange[]>([]);
  // Cuántos quedaron fuera de la ventana del plan, sumando la flota.
  const [ocultos, setOcultos] = useState(0);
  const [cargando, setCargando] = useState(false);

  const cola = useVehicles((s) => s.cola);
  const revision = useVehicles((s) => s.revisionHistorial);
  // Igual que en useOilChanges: lo editado queda en la lista hasta que llega
  // el dato del servidor, y una respuesta vieja no pisa a la más nueva.
  useEffect(() => {
    setItems((previos) => aplicarPendientes(previos, cola));
  }, [cola]);
  const pedido = useRef(0);

  const ids = vehicles.map((v) => v.id).join(',');

  const cargar = useCallback(async () => {
    const n = ++pedido.current;
    if (!ids) {
      setItems([]);
      setOcultos(0);
      return;
    }
    setCargando(true);
    try {
      const paginas = await Promise.all(
        ids
          .split(',')
          .map((id) =>
            vehiclesController
              .historial(id, { limit: limitPorVehiculo })
              // Que un vehículo falle no puede vaciar el historial de los
              // otros, ni el suyo: se conserva lo que ya había en pantalla.
              .catch(() => null),
          ),
      );

      if (n !== pedido.current) return;

      // `?? 0`: un backend anterior a la ventana del plan no manda el campo.
      if (paginas.every((p) => p !== null)) {
        setOcultos(paginas.reduce((t, p) => t + (p.hiddenByPlan ?? 0), 0));
      }

      const idsPedidos = ids.split(',');
      setItems((previos) =>
        aplicarPendientes(
          paginas
            .flatMap(
              (p, i) =>
                p?.items ?? previos.filter((c) => c.vehicleId === idsPedidos[i]),
            )
            .sort((a, b) => b.changedAt.localeCompare(a.changedAt)),
          useVehicles.getState().cola,
        ),
      );
    } finally {
      setCargando(false);
    }
  }, [ids, limitPorVehiculo]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar, revision]),
  );

  return { items, ocultos, cargando, recargar: cargar };
}
