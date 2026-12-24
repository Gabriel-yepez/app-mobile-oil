// Historial completo — resumen de inversión en la moneda del perfil + lista de todos los cambios
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Box, Col, Row, Scroll, Touchable, Txt, useAppColors } from '../ui';
import { radius } from '../theme';
import { Card, FilterChip, FilterChips, IconBtn, VehicleThumb } from '../components/primitives';
import { Icon } from '../components/Icon';
import { fmtDecimal, fmtKm, fmtFecha } from '../utils/format';
import { gastoPorMes } from '../utils/inversion';
import { useVehicles } from '../store/useVehicles';
import { useAllOilChanges } from '../hooks/useAllOilChanges';
import { usePrecio } from '../hooks/usePrecio';
import { useTasaBcv } from '../store/tasaBcv';
import { usePlan } from '../store/suscripcion';
import { useStore } from '../store/useStore';
import { toast } from '../store/toast';
import { exportarHistorialPdf } from '../data/exportarHistorial';
import { textoDeError } from '../utils/errores';
import type { RootStackParamList } from '../navigation/types';

// El filtro tiene DOS niveles y no una sola fila larga de chips: con un chip
// por vehículo, una flota de seis ya no entra en pantalla. Primero se elige el
// tipo (Todos / Carros / Motos) y, si se eligió uno, aparece debajo la lista de
// vehículos de ESE tipo para afinar. Así la segunda fila nunca es más larga que
// los vehículos de una categoría.
type Kind = 'all' | 'car' | 'moto';

export function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const c = useAppColors();
  const { items: changes, ocultos } = useAllOilChanges();
  const plan = usePlan();
  const titular = useStore((s) => s.profile.fullName);
  const [exportando, setExportando] = useState(false);
  const vehicles = useVehicles((s) => s.vehicles);
  const [kind, setKind] = useState<Kind>('all');
  const [elegido, setElegido] = useState<string>('all');
  const tasa = useTasaBcv((s) => s.tasa);
  const precio = usePrecio();

  const vehicleOf = (id: string) => vehicles.find((v) => v.id === id);

  // Un cambio no tiene tipo propio: lo hereda del vehículo al que pertenece.
  const kindOf = (vehicleId: string) => vehicleOf(vehicleId)?.kind;

  const delTipo = kind === 'all' ? [] : vehicles.filter((v) => v.kind === kind);

  // El vehículo elegido puede haber dejado de valer: se borró, o se cambió el
  // tipo de arriba. En vez de dejar la lista vacía sin explicación, se cae a
  // "todos los de este tipo".
  const vid = delTipo.some((v) => v.id === elegido) ? elegido : 'all';

  const coincide = (vehicleId: string) => {
    if (kind === 'all') return true;
    if (vid !== 'all') return vehicleId === vid;
    return kindOf(vehicleId) === kind;
  };

  const cuenta = (predicado: (vehicleId: string) => boolean) =>
    changes.filter((ch) => predicado(ch.vehicleId)).length;

  const filtered = changes.filter((ch) => coincide(ch.vehicleId));

  const chipsTipo: FilterChip<Kind>[] = [
    { id: 'all', label: 'Todos', n: changes.length },
    { id: 'car', label: 'Carros', n: cuenta((id) => kindOf(id) === 'car') },
    { id: 'moto', label: 'Motos', n: cuenta((id) => kindOf(id) === 'moto') },
  ];

  const chipsVehiculo: FilterChip<string>[] = [
    { id: 'all', label: kind === 'moto' ? 'Todas' : 'Todos', n: cuenta((id) => kindOf(id) === kind) },
    ...delTipo.map((v) => ({
      id: v.id,
      label: `${v.brand} ${v.model}`,
      n: cuenta((id) => id === v.id),
    })),
  ];

  const elegirTipo = (k: Kind) => {
    setKind(k);
    // Cambiar de tipo limpia el vehículo: el de antes es de la otra categoría.
    setElegido('all');
  };

  // El PDF sigue al filtro, igual que el total: si se está mirando una moto,
  // se exporta esa moto.
  const vehiculosDelFiltro =
    kind === 'all' ? vehicles : vid !== 'all' ? vehicles.filter((v) => v.id === vid) : delTipo;

  const exportar = async () => {
    if (exportando) return;
    if (!plan?.exportPdf) {
      Alert.alert(
        'Exportar a PDF es del plan Pro',
        'Con Pro puedes descargar tu historial completo en PDF y compartirlo.',
        [
          { text: 'Ahora no', style: 'cancel' },
          { text: 'Ver planes', onPress: () => navigation.navigate('Subscription') },
        ],
      );
      return;
    }
    setExportando(true);
    try {
      await exportarHistorialPdf({ titular, vehiculos: vehiculosDelFiltro });
    } catch (e) {
      toast.error(textoDeError(e));
    } finally {
      setExportando(false);
    }
  };

  // El total es de todos los años y sigue al filtro: un "invertido" que
  // incluye carros encima de una lista de solo motos no se entiende.
  const totalUsd = filtered.reduce((sum, ch) => sum + (ch.costUsd ?? 0), 0);
  const total = precio(totalUsd);

  // El gráfico, en cambio, es del año en curso: doce barras de ENE a DIC. Por
  // eso lleva su propio rótulo con el año, para no leerse como el desglose
  // del total de arriba.
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const barras = gastoPorMes(filtered, anio);
  // Con todo en cero no hay escala: se evita el 0/0 y las barras quedan planas.
  const maxBar = Math.max(...barras) || 1;

  return (
    <Box f={1} bg="$bg3">
      {/* top bar */}
      <Row jc="space-between" px="$xl" pb={14} pt={insets.top + 12}>
        <Row gap="$md">
          {navigation.canGoBack() ? (
            <IconBtn icon={<Icon name="chevL" color={c.ink} size={20} />} onPress={() => navigation.goBack()} />
          ) : null}
          <Col>
            <Txt fos={12} tone="muted" ls={1} caps>
              Historial
            </Txt>
            <Txt font="display" fos={26} ls={-0.5}>
              {filtered.length} {filtered.length === 1 ? 'cambio' : 'cambios'}
            </Txt>
          </Col>
        </Row>
        {changes.length > 0 ? (
          <IconBtn
            icon={<Icon name="pdf" color={exportando ? c.muted2 : c.ink} size={20} />}
            onPress={() => void exportar()}
          />
        ) : null}
      </Row>

      <Scroll bg="$bg3" contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        {/* inversión */}
        <Box px="$lg" pb={14}>
          <LinearGradient
            colors={[c.primary, c.primary2]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: radius.lg, padding: 16 }}
          >
            <Txt font="bold" fos={11} tone="onDarkMuted" ls={1.2} caps>
              Inversión total
            </Txt>
            <Row ai="baseline" gap="$sm" mt={6}>
              <Txt font="mono" fos={32} tone="onDark" ls={-1}>{total.principal}</Txt>
              {total.detalle ? (
                <Txt fos={12} tone="onDarkSoft">{total.detalle}</Txt>
              ) : null}
            </Row>
            {/* La tasa solo explica una conversión: en dólares, o sin tasa
                todavía (primera vez y sin señal), no hay nada que explicar. */}
            {tasa && total.convertido ? (
              <Txt fos={11} tone="onDarkMuted" mt={2}>
                Tasa BCV {fmtDecimal(tasa.bsPerUsd)} Bs.S/USD · {fmtFecha(tasa.effectiveDate)}
              </Txt>
            ) : null}

            <Txt font="bold" fos={10} tone="onDarkMuted" ls={1.2} caps mt={14}>
              Por mes · {anio}
            </Txt>

            {/* mini bar chart */}
            <Row mt={8} h={50} ai="flex-end" gap={6}>
              {barras.map((usd, i) => (
                <Box
                  key={i}
                  f={1}
                  br={3}
                  // Se resalta el mes en curso, no la última barra: diciembre
                  // es la última aunque todavía no haya llegado.
                  bg={i === hoy.getMonth() ? '$accent2' : 'rgba(255,255,255,0.18)'}
                  // Un mes sin gasto deja un trazo mínimo en vez de un hueco,
                  // para que se lean los doce meses del año.
                  height={usd > 0 ? `${(usd / maxBar) * 100}%` : 2}
                  transition="gauge"
                  enterStyle={{ height: 0 }}
                />
              ))}
            </Row>
            <Row mt={6} jc="space-between">
              {['ENE', 'ABR', 'JUL', 'OCT', 'DIC'].map((m) => (
                <Txt key={m} font="monoMed" fos={10} tone="onDarkMuted">
                  {m}
                </Txt>
              ))}
            </Row>
          </LinearGradient>
        </Box>

        {/* Lo que la ventana del plan dejó fuera. Sin esto, el gratis vería
            desaparecer cambios viejos sin saber por qué. */}
        {ocultos > 0 && plan?.historyMonths ? (
          <Box px="$lg" pb={14}>
            <Touchable onPress={() => navigation.navigate('Subscription')} fade>
              <Row gap={10} ai="center" br={14} bg="$bg2" p={14}>
                <Icon name="history" color={c.accent} size={20} />
                <Txt f={1} fos={13} lh={19} tone="muted">
                  {ocultos === 1 ? 'Hay 1 cambio' : `Hay ${ocultos} cambios`} de hace más de {plan.historyMonths} meses
                  que tu plan {plan.name} no muestra. Pásate a Pro para verlos.
                </Txt>
                <Icon name="chevR" color={c.muted2} size={18} />
              </Row>
            </Touchable>
          </Box>
        ) : null}

        {/* Filtros: debajo del hero y encima de la lista, que es lo que
            gobiernan. Arriba del hero quedaban lejos de su efecto. */}
        <Col gap="$sm" pb={14}>
          <FilterChips chips={chipsTipo} value={kind} onChange={elegirTipo} px={20} />

          {/* La segunda fila solo existe cuando hay un tipo elegido y más de un
              vehículo de ese tipo: con uno solo, afinar no filtra nada. */}
          {delTipo.length > 1 ? (
            <FilterChips
              chips={chipsVehiculo}
              value={vid}
              onChange={setElegido}
              scrollable
              px={20}
            />
          ) : null}
        </Col>

        {/* lista */}
        <Col gap={10} px="$lg">
          {/* Con filtro puesto la lista puede quedar vacía: sin esto se ve una
              pantalla en blanco y parece que algo se rompió. */}
          {filtered.length === 0 ? (
            <Txt fos={13} tone="muted2" ta="center" py="$2xl">
              Todavía no hay cambios registrados con este filtro.
            </Txt>
          ) : null}

          {filtered.map((h) => {
            const v = vehicleOf(h.vehicleId);
            const costo = precio(h.costUsd ?? 0);
            return (
              <Touchable
                key={h.id}
                fade
                accessibilityRole="button"
                accessibilityHint="Corregir o eliminar este cambio"
                onPress={() => navigation.navigate('AddOil', { vehicleId: h.vehicleId, cambio: h })}
              >
                <Card fd="row" ai="center" gap="$md">
                  <VehicleThumb kind={v?.kind ?? 'car'} color={v?.color ?? '#1F2937'} size={42} />
                  <Col f={1}>
                    <Txt font="bold" fos={14} ls={-0.1}>
                      {v ? `${v.brand} ${v.model}` : 'Vehículo'}
                    </Txt>
                    <Txt fos={12} tone="muted" mt={1}>
                      <Txt font="monoMed" fos={12} tone="muted">{fmtFecha(h.changedAt)}</Txt> ·{' '}
                      <Txt font="monoMed" fos={12} tone="muted">{fmtKm(h.km)}</Txt> km
                    </Txt>
                    <Txt fos={12} tone="muted2" mt={1}>
                      {h.oilBrand} {h.oilTag} {h.oilViscosity}
                    </Txt>
                  </Col>
                  <Col ai="flex-end">
                    <Txt font="mono" fos={14}>{costo.principal}</Txt>
                    {costo.detalle ? <Txt fos={10} tone="muted2">{costo.detalle}</Txt> : null}
                  </Col>
                  <Icon name="edit" color={c.muted2} size={14} />
                </Card>
              </Touchable>
            );
          })}
        </Col>
      </Scroll>
    </Box>
  );
}
