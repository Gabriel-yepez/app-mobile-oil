// Registrar cambio de aceite — también es el Paso 3/3 del flujo agregar vehículo,
// y la corrección de un cambio ya registrado (`cambio` en los parámetros)
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Box, Col, Row, Scroll, Touchable, Txt, useAppColors, useShadows } from '../ui';
import { Btn, Card, Field, IconBtn, Input, Select } from '../components/primitives';
import { StepHeader } from '../components/StepHeader';
import { Icon } from '../components/Icon';
import { VISCOSITIES } from '../data/mock';
import { fmtFecha, fmtKm } from '../utils/format';
import { formDe, inputDe, parcheDe } from '../utils/cambioAceite';
import { DateField } from '../components/DateField';
import { useShops, useTalleres } from '../store/useShops';
import { nombreValido as tallerValido, sugerirParecida } from '../data/talleres/nombre';
import { useVehicles } from '../store/useVehicles';
import { useOilStatus } from '../hooks/useOilStatus';
import { quedaCupoCambio, useSuscripcion } from '../store/suscripcion';

import { RootScreenProps } from '../navigation/types';

const INTERVALS = [3000, 5000, 7500, 10000];
/** El otro eje del ciclo: "5.000 km o 6 meses, lo que ocurra primero". */
const MESES = [3, 6, 9, 12];

/** El paso del que está más cerca: dónde cae el punto de la pista cuando el
 *  valor guardado no es ninguno de los cuatro. */
const pasoMasCercano = (km: number) =>
  INTERVALS.reduce(
    (mejor, v, i) => (Math.abs(v - km) < Math.abs(INTERVALS[mejor] - km) ? i : mejor),
    0,
  );

export function AddOilScreen({ navigation, route }: RootScreenProps<'AddOil'>) {
  const insets = useSafeAreaInsets();
  const c = useAppColors();
  const sh = useShadows();
  const { vehicleId, draft, cambio: original } = route.params ?? {};
  const vehicles = useVehicles((s) => s.vehicles);
  const addVehicle = useVehicles((s) => s.addVehicle);
  const registrarCambio = useVehicles((s) => s.registrarCambio);
  const editarCambio = useVehicles((s) => s.editarCambio);
  const borrarCambio = useVehicles((s) => s.borrarCambio);
  const suscripcion = useSuscripcion((s) => s.suscripcion);

  const vehicle = vehicleId
    ? vehicles.find((v) => v.id === vehicleId)
    : undefined;
  const { data: estado } = useOilStatus(vehicleId ?? null);
  // El odómetro del vehículo ya no es un campo suyo: se toma la última lectura
  // conocida, que es lo que el usuario va a ver hoy en el tablero. La de la
  // ficha ya está en memoria: `estado` llega después del primer render, tarde
  // para el valor inicial del campo, que quedaba en 0.
  const baseKm = draft?.km ?? estado?.odometer?.km ?? vehicle?.odometer?.km ?? 0;

  // Corrigiendo, todo arranca con lo que se guardó.
  const [inicial] = useState(() => (original ? formDe(original) : null));

  // Texto libre: cada quien usa lo que consigue y lo llama como lo conoce.
  const [oilName, setOilName] = useState(inicial?.nombre ?? '');
  const [viscosity, setViscosity] = useState(inicial?.viscosidad ?? '');
  const [oilType, setOilType] = useState(inicial?.tipo ?? '');
  const [errorAceite, setErrorAceite] = useState<string | null>(null);
  const [errorViscosidad, setErrorViscosidad] = useState<string | null>(null);
  const [changeKm, setChangeKm] = useState(inicial?.km ?? String(baseKm));
  // El valor y no su posición: un cambio guardado puede tener un intervalo que
  // no es ninguno de los pasos, y abrirlo no debe redondeárselo.
  const [interval, setIntervalo] = useState(inicial?.intervalKm ?? INTERVALS[1]);
  const intervalIdx = pasoMasCercano(interval);
  // Los dos ejes los elige el usuario. Se precargan con lo que ÉL mismo usó
  // en el ciclo anterior de este vehículo: no es una sugerencia inventada,
  // es su propio número.
  const [meses, setMeses] = useState(() => {
    if (inicial) return inicial.intervalMonths;
    const previo = estado?.cycle?.intervalMonths;
    return previo && MESES.includes(previo) ? previo : MESES[1];
  });
  // Medianoche UTC del día del teléfono: es lo que guarda y muestra el backend.
  const [date, setDate] = useState(() => {
    if (inicial) return inicial.fecha;
    const d = new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString();
  });
  const [cost, setCost] = useState(inicial?.costo ?? '32.00');
  // Opcional: no todo el mundo recuerda o quiere decir dónde lo hizo.
  const [shop, setShop] = useState(inicial?.taller ?? '');
  const talleres = useTalleres();
  const agregarTaller = useShops((s) => s.agregar);

  // Igual que pedirMarcaNueva en el paso 2: valida, y si se parece a uno que
  // ya existe pregunta antes de sumar un casi-duplicado al catálogo de todos.
  const pedirTallerNuevo = (texto: string) => {
    if (!tallerValido(texto)) {
      Alert.alert(
        'Ese nombre no sirve',
        'Usa letras, números, espacios y signos simples (. , - & # ( )). Máximo 60 caracteres.',
      );
      return;
    }

    const parecido = sugerirParecida(texto, talleres);
    if (parecido) {
      Alert.alert(`¿Quisiste decir ${parecido}?`, `Escribiste «${texto}».`, [
        { text: `Usar ${parecido}`, onPress: () => setShop(parecido) },
        {
          text: `Crear «${texto}»`,
          style: 'destructive',
          onPress: () => {
            agregarTaller(texto);
            setShop(texto);
          },
        },
      ]);
      return;
    }

    agregarTaller(texto);
    setShop(texto);
  };

  // En un vehículo que ya existe, lo más probable es que repita el aceite del
  // cambio anterior. El estado llega después del primer render, así que se
  // precarga cuando aparece y solo si el usuario no empezó a escribir. Al
  // corregir no: un campo vacío es lo que se guardó, no uno por llenar.
  const aceitePrevio = original ? undefined : estado?.oil;
  useEffect(() => {
    if (!aceitePrevio) return;
    setOilName((v) => v || `${aceitePrevio.brand} ${aceitePrevio.tag}`.trim());
    setViscosity((v) => v || aceitePrevio.viscosity);
    setOilType((v) => v || (aceitePrevio.type ?? ''));
  }, [aceitePrevio]);

  // La pista del intervalo se arrastra o se toca: el valor salta al paso más
  // cercano a la posición del dedo. El arrastre solo se activa en horizontal,
  // así un dedo que baja por la pantalla sigue haciendo scroll.
  const [anchoPista, setAnchoPista] = useState(0);
  const gestoPista = useMemo(() => {
    const irA = (x: number) => {
      if (anchoPista <= 0) return;
      const pct = Math.min(1, Math.max(0, x / anchoPista));
      setIntervalo(INTERVALS[Math.round(pct * (INTERVALS.length - 1))]);
    };
    const arrastre = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetX([-6, 6])
      .failOffsetY([-12, 12])
      .onStart((e) => irA(e.x))
      .onUpdate((e) => irA(e.x));
    const toque = Gesture.Tap()
      .runOnJS(true)
      .onEnd((e) => irA(e.x));
    return Gesture.Race(arrastre, toque);
  }, [anchoPista]);
  const nextKm = useMemo(() => (parseInt(changeKm, 10) || 0) + interval, [changeKm, interval]);

  const subtitle = draft
    ? `${draft.brand} ${draft.model} · ${draft.plate}`
    : vehicle
      ? `${vehicle.brand} ${vehicle.model} · ${vehicle.plate}`
      : '';

  const form = {
    nombre: oilName,
    viscosidad: viscosity,
    tipo: oilType,
    km: changeKm,
    intervalKm: interval,
    intervalMonths: meses,
    fecha: date,
    costo: cost,
    taller: shop,
  };

  const borrar = () => {
    if (!original) return;
    Alert.alert(
      '¿Eliminar este cambio?',
      `${fmtFecha(original.changedAt)} · ${fmtKm(original.km)} km. No se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => {
            borrarCambio(original.id);
            navigation.goBack();
          },
        },
      ],
    );
  };

  const save = () => {
    const nombre = oilName.trim();
    const visc = viscosity.trim();
    if (!nombre) setErrorAceite('Escribe el aceite que usa.');
    if (!visc) setErrorViscosidad('Escribe la viscosidad.');
    if (!nombre || !visc) return;

    if (original) {
      // Sin nada cambiado no hay nada que mandar.
      const patch = parcheDe(original, form);
      if (Object.keys(patch).length > 0) editarCambio(original.id, patch);
      navigation.goBack();
      return;
    }

    // Antes de encolar: sin esto, el cambio se vería guardado y el servidor
    // lo rechazaría al sincronizar. Solo se conoce el uso del mes en curso;
    // uno de otro mes lo decide el servidor.
    if (!quedaCupoCambio(suscripcion, date)) {
      Alert.alert(
        'Llegaste al tope del mes',
        `Tu plan ${suscripcion?.plan.name} permite ${suscripcion?.plan.maxChangesPerMonth} cambios de aceite por mes. Pásate a Pro para registrar más.`,
        [
          { text: 'Ahora no', style: 'cancel' },
          { text: 'Ver planes', onPress: () => navigation.navigate('Subscription') },
        ],
      );
      return;
    }

    const cambio = inputDe(form);

    if (draft) {
      // Paso 3 del flujo agregar vehículo: crea el vehículo y su primer ciclo.
      // Las dos escrituras van a la cola en orden, así que el cambio llega
      // después del vehículo aunque no haya señal en este momento.
      const { km: _kmInicial, ...ficha } = draft;
      const id = addVehicle(ficha);
      registrarCambio(id, cambio);
      navigation.popToTop();
    } else if (vehicle) {
      registrarCambio(vehicle.id, cambio);
      navigation.goBack();
    }
  };

  const sliderPct = (intervalIdx / (INTERVALS.length - 1)) * 100;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Box f={1} bg="$bg3">
        {/* Esta pantalla es el paso 3 del alta, pero también se abre sola para
            registrar un cambio en un vehículo que ya existe: ahí no hay pasos
            que contar y el header vuelve a ser un título. */}
        {draft ? (
          <StepHeader step={3} total={3} onBack={() => navigation.goBack()} />
        ) : (
          <Row jc="space-between" px="$xl" pt={insets.top + 12}>
            <IconBtn icon={<Icon name="chevL" color={c.ink} size={20} />} onPress={() => navigation.goBack()} />
            <Txt font="mono" fos={11} tone="muted" ls={1}>{original ? 'EDITAR CAMBIO' : 'NUEVO CAMBIO'}</Txt>
            <Box w={36} />
          </Row>
        )}

        <Scroll bg="$bg3" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
          <Col px="$2xl" pb="$sm" pt="$xl">
            <Txt font="display" fos={26} lh={30} ls={-0.5}>
              {draft
                ? 'Registre el aceite que usa en su vehículo'
                : original
                  ? 'Corregir cambio de aceite'
                  : 'Registrar cambio de aceite'}
            </Txt>
            {subtitle ? (
              <Txt fos={14} tone="muted" mt={6}>{subtitle}</Txt>
            ) : null}
          </Col>

          <Col gap="$md" px="$lg" pt="$lg">
            {/* Card 1 — Aceite */}
            <Card gap={14}>
              <Field label="Nombre del aceite" error={errorAceite ?? ''}>
                <Input
                  value={oilName}
                  onChangeText={(t) => {
                    setOilName(t);
                    setErrorAceite(null);
                  }}
                  placeholder="Pennzoil Platinum"
                  autoCapitalize="words"
                  maxLength={60}
                  invalid={!!errorAceite}
                />
              </Field>
              <Row gap="$md" ai="flex-start">
                <Box f={1}>
                  <Field label="Viscosidad" error={errorViscosidad ?? ''}>
                    <Input
                      value={viscosity}
                      onChangeText={(t) => {
                        setViscosity(t.toUpperCase());
                        setErrorViscosidad(null);
                      }}
                      placeholder="5W-30"
                      mono
                      autoCapitalize="characters"
                      autoCorrect={false}
                      maxLength={20}
                      invalid={!!errorViscosidad}
                    />
                  </Field>
                </Box>
                <Box f={1}>
                  <Field label="Tipo" suffix="opcional">
                    <Input
                      value={oilType}
                      onChangeText={setOilType}
                      placeholder="Sintético"
                      autoCapitalize="sentences"
                      maxLength={30}
                    />
                  </Field>
                </Box>
              </Row>

              {/* Atajos de viscosidad: llenan el campo, no lo limitan. */}
              <Row flexWrap="wrap" gap={6}>
                {VISCOSITIES.map((v) => {
                  const isActive = v === viscosity;
                  return (
                    <Touchable
                      key={v}
                      onPress={() => {
                        setViscosity(v);
                        setErrorViscosidad(null);
                      }}
                      fade
                      transition="quick"
                      h={30}
                      ai="center"
                      jc="center"
                      br="$pill"
                      px="$md"
                      bg={isActive ? '$solid' : '$surface'}
                      bw={isActive ? 0 : 1}
                      bc="$line"
                    >
                      <Txt font="mono" fos={12} tone={isActive ? 'onSolid' : 'muted'}>
                        {v}
                      </Txt>
                    </Touchable>
                  );
                })}
              </Row>
            </Card>

            {/* Card 2 — Kilometraje */}
            <Card gap={14}>
              <Row mb={-4} gap="$sm">
                <Box h={14} w={4} br={2} bg="$accent" />
                <Txt font="bold" fos={11} tone="muted" ls={1.2} caps>
                  Kilometraje
                </Txt>
              </Row>
              <Field label="Kilometraje del cambio" suffix="km">
                <Input
                  value={changeKm}
                  onChangeText={setChangeKm}
                  mono
                  keyboardType="number-pad"
                  right={<Txt font="monoMed" fos={12} tone="muted">km</Txt>}
                />
              </Field>
              <Field label="Próximo cambio a" suffix="km">
                <Input
                  value={String(nextKm)}
                  editable={false}
                  mono
                  right={<Txt font="monoMed" fos={12} tone="muted">km</Txt>}
                />
              </Field>

              {/* slider de intervalo */}
              <Col>
                <Row mb="$sm" jc="space-between">
                  <Txt font="semi" fos={12} tone="muted">Intervalo</Txt>
                  <Txt font="mono" fos={13}>{fmtKm(interval)} km</Txt>
                </Row>
                {/* 44 de alto para el dedo; el margen negativo lo deja ocupando
                    los mismos 22 de antes en el diseño. */}
                <GestureDetector gesture={gestoPista}>
                  <Box
                    h={44}
                    my={-11}
                    jc="center"
                    onLayout={(e) => setAnchoPista(e.nativeEvent.layout.width)}
                  >
                    <Box h={6} br={3} bg="$bg2">
                      <Box h="100%" br={3} bg="$accent" width={`${sliderPct}%`} transition="quick" />
                    </Box>
                    <Box
                      pos="absolute"
                      ml={-11}
                      h={22}
                      w={22}
                      br="$pill"
                      bw={3}
                      bc="$accent"
                      bg="$surface"
                      left={`${sliderPct}%`}
                      transition="quick"
                      style={sh.card}
                    />
                  </Box>
                </GestureDetector>
                <Row mt={6} jc="space-between">
                  {INTERVALS.map((v, i) => (
                    <Touchable key={v} onPress={() => setIntervalo(v)} hitSlop={10} fade>
                      <Txt font="monoMed" fos={10} tone={v === interval ? 'accent' : 'muted2'}>
                        {fmtKm(v)}
                      </Txt>
                    </Touchable>
                  ))}
                </Row>
              </Col>

              {/* El segundo eje. Vale el que se cumpla primero: al que maneja
                  poco se le vence por meses mucho antes que por kilómetros. */}
              <Col>
                <Row mb="$sm" jc="space-between">
                  <Txt font="semi" fos={12} tone="muted">
                    O cada
                  </Txt>
                  <Txt font="mono" fos={13}>{meses} meses</Txt>
                </Row>
                <Row gap="$sm">
                  {MESES.map((m) => (
                    <Touchable
                      key={m}
                      f={1}
                      onPress={() => setMeses(m)}
                      fade
                      ai="center"
                      py={8}
                      br="$md"
                      bw={1}
                      bc={m === meses ? '$accent' : '$line'}
                      bg={m === meses ? '$accentSoft' : 'transparent'}
                    >
                      <Txt
                        font="monoMed"
                        fos={12}
                        tone={m === meses ? 'accent' : 'muted2'}
                      >
                        {m}m
                      </Txt>
                    </Touchable>
                  ))}
                </Row>
              </Col>
            </Card>

            {/* Card 3 — Detalles */}
            <Card gap={14}>
              <Row gap="$md" ai="flex-start">
                <Box f={1}>
                  <Field label="Fecha">
                    <DateField value={date} onChange={setDate} titulo="Fecha del cambio" noFuturo />
                  </Field>
                </Box>
                <Box f={1}>
                  <Field label="Costo">
                    <Input
                      value={cost}
                      onChangeText={setCost}
                      mono
                      keyboardType="decimal-pad"
                      prefix="$"
                      right={
                        <Box br={4} bg="$bg2" px={6} py={2}>
                          <Txt font="monoMed" fos={11} tone="muted">USD</Txt>
                        </Box>
                      }
                    />
                  </Field>
                </Box>
              </Row>
              <Field label="Lubricentro / Taller" suffix="opcional">
                <Select
                  value={shop}
                  placeholder="Selecciona el taller"
                  options={talleres}
                  onChange={setShop}
                  searchable
                  onAddNew={pedirTallerNuevo}
                  nuevo="un taller nuevo"
                />
              </Field>
            </Card>

            {original ? (
              <Btn kind="danger" size="md" icon={<Icon name="trash" color={c.dangerInk} size={18} />} onPress={borrar}>
                Eliminar cambio
              </Btn>
            ) : null}
          </Col>
        </Scroll>

        {/* Debajo del scroll y no flotando encima: con el teclado abierto, el
            sistema desplaza el campo activo hasta donde termina el scroll, y
            una barra flotante lo dejaría tapado. */}
        <Box bg="$bg" px="$xl" pt="$lg" pb={Math.max(insets.bottom, 24) + 12}>
          <Btn kind="primary" size="lg" icon={<Icon name="check" color="#fff" size={20} />} onPress={save}>
            {draft ? 'Guardar vehículo' : original ? 'Guardar corrección' : 'Guardar cambio'}
          </Btn>
        </Box>
      </Box>
    </KeyboardAvoidingView>
  );
}
