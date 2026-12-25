// Ruédalo — entry point: fuentes + tema del sistema + navegación
import React, { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TamaguiProvider, Theme } from '@tamagui/core';
import { useFonts, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { JetBrainsMono_600SemiBold, JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono';
import config from './tamagui.config';
import { useAppColors, useColorScheme, useNativeAppearance } from './src/ui';
import { useThemePref } from './src/store/themePref';
import { AppNavigator } from './src/navigation';
import { navigationRef, runWhenReady } from './src/navigation/navigationRef';
import { ToastHost } from './src/components/Toast';
import { LockScreen } from './src/screens/LockScreen';
import { useAuth } from './src/store/auth';
import { useBloqueo } from './src/store/bloqueo';
import { useStore } from './src/store/useStore';
import { useSuscripcion } from './src/store/suscripcion';
import { useVehicles } from './src/store/useVehicles';
import { useBrands } from './src/store/useBrands';
import { useShops } from './src/store/useShops';
import { useColors } from './src/store/useColors';
import {
  limpiarAvisosLocales,
  registrarDispositivo,
  useNotificationResponse,
} from './src/notifications';
import { destapar, ocultarVistaPrevia } from './src/utils/resguardo';

/** Cada cuánto se reintenta confirmar la sesión tras abrir sin conexión. */
const REINTENTO_SESION_MS = 30_000;

export default function App() {
  // Preferencia del usuario y, si eligió "sistema", el ajuste del teléfono.
  // Para que "sistema" reaccione en caliente hace falta userInterfaceStyle:
  // "automatic" en app.json — si queda en "light", el SO reporta siempre
  // 'light'. "Claro" y "Oscuro" mandan igual, porque no consultan al sistema.
  const scheme = useColorScheme();

  // Lleva la preferencia al lado nativo: teclado, Alert y menús del sistema.
  // Sin esto, elegir "oscuro" deja la app oscura pero el teclado claro.
  useNativeAppearance();
  const themeHydrated = useThemePref((s) => s.hydrated);

  // Los avisos los decide y los manda el servidor. Esto solo cancela, una
  // vez, los que dejó programados la versión anterior de la app: viven en el
  // SO y sobrevivirían a la actualización, saliendo además de los push.
  // Va antes del return temprano por fuentes: los hooks deben llamarse
  // siempre en el mismo orden.
  useEffect(() => {
    void limpiarAvisosLocales();
  }, []);
  useNotificationResponse();

  // Sesión: abre con la guardada en el almacenamiento seguro y la confirma
  // contra /me por detrás, así que sin conexión también se entra.
  // Va antes del return temprano por fuentes, como el resto de hooks.
  const authStatus = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const bootstrap = useAuth((s) => s.bootstrap);
  const confirmar = useAuth((s) => s.confirmar);
  const confirmada = useAuth((s) => s.confirmada);
  const caducada = useAuth((s) => s.caducada);
  // Lo que habla con el servidor espera a esto y no a `authed`: abriendo sin
  // conexión fallaría todo, y no volvería a intentarse al recuperarla.
  const conectado = authStatus === 'authed' && confirmada;
  const setProfile = useStore((s) => s.setProfile);

  // La flota: se hidrata del almacenamiento local siempre, y solo se refresca
  // y sincroniza con sesión activa. Hidratar sin sesión igual es correcto —
  // es lo que hace que la app abra mostrando los vehículos sin esperar red.
  const hidratarFlota = useVehicles((s) => s.hidratar);
  const refrescarFlota = useVehicles((s) => s.refresh);
  const sincronizarFlota = useVehicles((s) => s.sincronizar);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Se abrió sin conexión: se vuelve a preguntar cada tanto y al volver a la
  // app. En cuanto conteste, `conectado` cambia y se sincroniza lo pendiente.
  const porConfirmar = authStatus === 'authed' && !confirmada;
  useEffect(() => {
    if (!porConfirmar) return;
    const reloj = setInterval(() => void confirmar(), REINTENTO_SESION_MS);
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') void confirmar();
    });
    return () => {
      clearInterval(reloj);
      sub.remove();
    };
  }, [porConfirmar, confirmar]);

  // La ruta inicial solo se decide al montar el navegador: si la sesión cae
  // con la app abierta hay que llevarlo al Login.
  useEffect(() => {
    if (!caducada) return;
    runWhenReady(() =>
      navigationRef.reset({
        index: 0,
        routes: [{ name: 'Login', params: { aviso: 'Tu sesión caducó. Entra de nuevo.' } }],
      }),
    );
  }, [caducada]);

  // También con `null`: al cerrar sesión el perfil se vacía, para que quien
  // entre después no vea por un instante los datos del anterior.
  useEffect(() => {
    setProfile(user);
  }, [user, setProfile]);

  // El plan sigue a la sesión igual que el perfil: se carga al entrar y se
  // olvida al salir, porque es de la cuenta y no del teléfono.
  const cargarSuscripcion = useSuscripcion((s) => s.cargar);
  const limpiarSuscripcion = useSuscripcion((s) => s.limpiar);
  useEffect(() => {
    // Solo con la sesión cerrada, no mientras se lee: vaciarla en cada arranque
    // borraba el plan guardado, que es lo que se muestra sin conexión.
    if (authStatus === 'guest') limpiarSuscripcion();
    else if (conectado) void cargarSuscripcion();
  }, [authStatus, conectado, cargarSuscripcion, limpiarSuscripcion]);

  useEffect(() => {
    void hidratarFlota();
  }, [hidratarFlota]);

  // El catálogo de marcas sigue el mismo ciclo que la flota.
  const hidratarMarcas = useBrands((s) => s.hidratar);
  const refrescarMarcas = useBrands((s) => s.refresh);
  const sincronizarMarcas = useBrands((s) => s.sincronizar);

  useEffect(() => {
    void hidratarMarcas();
  }, [hidratarMarcas]);

  // Los talleres siguen el mismo ciclo que las marcas: catálogo común que el
  // usuario puede ampliar, con su cola.
  const hidratarTalleres = useShops((s) => s.hidratar);
  const refrescarTalleres = useShops((s) => s.refresh);
  const sincronizarTalleres = useShops((s) => s.sincronizar);

  useEffect(() => {
    void hidratarTalleres();
  }, [hidratarTalleres]);

  useEffect(() => {
    if (!conectado) return;
    // Primero se drena y después se refresca, por lo mismo que las marcas.
    void sincronizarTalleres()
      .then(() => refrescarTalleres())
      .catch(() => {});
  }, [conectado, refrescarTalleres, sincronizarTalleres]);

  // Los colores son solo lectura: hidratar y refrescar, sin cola que drenar.
  const hidratarColores = useColors((s) => s.hidratar);
  const refrescarColores = useColors((s) => s.refresh);

  useEffect(() => {
    void hidratarColores();
  }, [hidratarColores]);

  useEffect(() => {
    if (!conectado) return;
    void refrescarColores();
  }, [conectado, refrescarColores]);

  // Registra el dispositivo para las notificaciones push. Cubre los tres
  // caminos con un solo efecto —iniciar sesión, registrarse y arrancar con
  // sesión viva— porque los tres terminan en 'authed'. Es idempotente, así
  // que repetirlo en cada arranque es justo lo que se quiere: refresca el
  // `lastSeenAt` y revive el token que se hubiera apagado.
  useEffect(() => {
    if (!conectado) return;
    void registrarDispositivo();
  }, [conectado]);

  useEffect(() => {
    if (!conectado) return;
    // Igual que la flota: primero se drena lo pendiente y después se refresca.
    // Al revés, la respuesta del servidor pisaría una marca que el usuario
    // agregó sin señal y que todavía no se envió.
    void sincronizarMarcas()
      .then(() => refrescarMarcas())
      .catch(() => {});
  }, [conectado, refrescarMarcas, sincronizarMarcas]);

  useEffect(() => {
    if (!conectado) return;
    // Primero se drena lo pendiente y después se refresca: al revés, la
    // respuesta del servidor pisaría en pantalla los cambios que el usuario
    // hizo sin señal y que todavía no se enviaron.
    void sincronizarFlota()
      .then(() => refrescarFlota())
      .catch(() => {});
  }, [conectado, refrescarFlota, sincronizarFlota]);

  // Bloqueo con biometría: se decide una vez en el arranque y después cada vez
  // que la app vuelve de segundo plano.
  const bloqueoHydrated = useBloqueo((s) => s.hydrated);
  const bloqueoListo = useBloqueo((s) => s.listo);
  const bloqueada = useBloqueo((s) => s.bloqueada);
  const iniciarBloqueo = useBloqueo((s) => s.iniciar);
  const navegadorMontado = useRef(false);

  useEffect(() => {
    if (bloqueoHydrated) iniciarBloqueo();
  }, [bloqueoHydrated, iniciarBloqueo]);

  // Con el bloqueo activado, el selector de apps no enseña la pantalla.
  const bloqueoActivado = useBloqueo((s) => s.activado);
  const fondo = useAppColors().bg3;
  useEffect(() => {
    void ocultarVistaPrevia(bloqueoActivado ? fondo : null);
  }, [bloqueoActivado, fondo]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (estado) => {
      // 'inactive' no cuenta como salir: iOS pasa por ahí con el propio Face ID.
      if (estado === 'background') useBloqueo.getState().alSalir();
      else if (estado === 'active') {
        useBloqueo.getState().alVolver();
        // Dos cuadros después: para entonces, si tocaba bloquear, la pantalla
        // de bloqueo ya está pintada debajo de la tapa.
        requestAnimationFrame(() => requestAnimationFrame(() => void destapar()));
      }
    });
    return () => sub.remove();
  }, []);

  const [fontsLoaded] = useFonts({
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SpaceGrotesk_700Bold,
    JetBrainsMono_600SemiBold,
    JetBrainsMono_700Bold,
  });

  // Se espera también al tema guardado: si no, quien tenga "oscuro" ve un
  // destello claro en cada arranque. Es gratis — las fuentes tardan más que
  // leer una clave del almacenamiento.
  // Se espera también a la sesión, por el mismo motivo que al tema: decidir
  // la ruta antes de saber si hay token haría que quien ya entró viera un
  // destello del Login antes de saltar a Tabs.
  if (!fontsLoaded || !themeHydrated || authStatus === 'loading' || !bloqueoListo) return null;

  // Arrancando bloqueada no se monta el navegador: no hay datos que tapar. Una
  // vez montado se queda, para que un bloqueo no borre un formulario a medias.
  if (!bloqueada) navegadorMontado.current = true;

  return (
    // Raíz de gestos: por fuera de todo. Si falta, los gestos de
    // react-native-gesture-handler simplemente no disparan, sin error.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <TamaguiProvider config={config} defaultTheme={scheme}>
        <Theme name={scheme}>
          <SafeAreaProvider>
            <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
            {navegadorMontado.current ? (
              <AppNavigator scheme={scheme} authed={authStatus === 'authed'} />
            ) : null}
            {/* Después del navegador y dentro del SafeAreaProvider: así se
                pinta por encima de cualquier pantalla y conoce el notch. */}
            <ToastHost />
            <LockScreen />
          </SafeAreaProvider>
        </Theme>
      </TamaguiProvider>
    </GestureHandlerRootView>
  );
}
