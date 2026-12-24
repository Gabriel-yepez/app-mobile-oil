// Pantalla de bloqueo. Tapa la app hasta comprobar quién la abre.
//
// No es una pantalla del navegador: se podría volver atrás o saltarla con una
// notificación. Va por encima de todo, incluidos los modales nativos, y eso
// cada plataforma lo resuelve distinto:
//   - iOS: FullWindowOverlay. Un <Modal> no puede presentarse si ya hay otro
//     abierto, y justo ahí quedarían los datos a la vista.
//   - Android: <Modal>, que es una ventana nueva y sale sobre las abiertas.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Modal, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { Box, Col, Touchable, Txt, useAppColors } from '../ui';
import { BrandMark } from '../components/BrandMark';
import { Btn } from '../components/primitives';
import { navigationRef } from '../navigation/navigationRef';
import { useAuth } from '../store/auth';
import { useBloqueo } from '../store/bloqueo';

export function LockScreen() {
  const bloqueada = useBloqueo((s) => s.bloqueada);
  if (!bloqueada) return null;

  return Platform.OS === 'ios' ? (
    <FullWindowOverlay>
      <Contenido />
    </FullWindowOverlay>
  ) : (
    // onRequestClose vacío: el botón atrás no puede quitar el bloqueo.
    <Modal visible animationType="none" statusBarTranslucent onRequestClose={() => {}}>
      <Contenido />
    </Modal>
  );
}

function Contenido() {
  const insets = useSafeAreaInsets();
  const c = useAppColors();
  const desbloquear = useBloqueo((s) => s.desbloquear);
  const quitarPantalla = useBloqueo((s) => s.quitarPantalla);
  const signOut = useAuth((s) => s.signOut);

  const [aviso, setAviso] = useState('');
  const [saliendo, setSaliendo] = useState(false);
  // Un ref y no el estado: dos toques seguidos llegan antes del re-render y
  // abrirían dos veces el diálogo del sistema.
  const ocupado = useRef(false);

  const intentar = useCallback(async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    setAviso('');
    const r = await desbloquear();
    ocupado.current = false;
    if (r === 'sin-configurar') {
      setAviso(
        'Este teléfono ya no tiene Face ID, huella ni código configurados. Cierra sesión y entra con tu contraseña.',
      );
    }
  }, [desbloquear]);

  useEffect(() => {
    Keyboard.dismiss();
    void intentar();
  }, [intentar]);

  const salir = async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    setSaliendo(true);
    try {
      await signOut();
      // Primero se navega y después se destapa: al revés se vería la pantalla
      // que había debajo. En un arranque bloqueado no hay navegador todavía, y
      // al montarse ya arranca sin sesión.
      if (navigationRef.isReady()) {
        navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
      }
      quitarPantalla();
    } catch {
      setAviso('No pudimos cerrar la sesión. Inténtalo de nuevo.');
    } finally {
      ocupado.current = false;
      setSaliendo(false);
    }
  };

  return (
    <Box
      pos="absolute"
      t={0}
      l={0}
      r={0}
      b={0}
      bg="$bg3"
      px="$xl"
      style={{ paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 24) }}
    >
      <Col f={1} ai="center" jc="center" gap="$md">
        <BrandMark size={64} />
        <Txt font="display" fos={24} ta="center">
          Ruédalo está bloqueada
        </Txt>
        <Txt fos={14} lh={20} tone={aviso ? 'danger' : 'muted'} ta="center">
          {aviso || 'Confirma que eres tú para ver tus vehículos.'}
        </Txt>
      </Col>

      <Col gap="$lg">
        <Btn size="lg" onPress={() => void intentar()} disabled={saliendo}>
          Desbloquear
        </Btn>
        <Touchable
          onPress={() => void salir()}
          disabled={saliendo}
          ai="center"
          py="$sm"
          fade
        >
          <Txt font="semi" fos={14} col={c.danger}>
            {saliendo ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </Txt>
        </Touchable>
      </Col>
    </Box>
  );
}
