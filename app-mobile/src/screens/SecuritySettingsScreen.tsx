import React, { useState } from 'react';
import { Alert, Switch } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Box, Col, Row, Screen, Scroll, Touchable, Txt, useAppColors } from '../ui';
import { Card, IconBtn, SectionHead } from '../components/primitives';
import { Icon } from '../components/Icon';
import { useAuth } from '../store/auth';
import { useBloqueo } from '../store/bloqueo';
import { toast } from '../store/toast';
import type { RootStackParamList } from '../navigation/types';

export function SecuritySettingsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const c = useAppColors();
  const email = useAuth((s) => s.user?.email);
  const bloqueo = useBloqueo((s) => s.activado);
  const activar = useBloqueo((s) => s.activar);
  const desactivar = useBloqueo((s) => s.desactivar);
  const [confirmando, setConfirmando] = useState(false);

  // El switch refleja lo guardado, no el toque: si no se confirma la identidad
  // vuelve solo a donde estaba.
  const cambiarBloqueo = async (encender: boolean) => {
    if (confirmando) return;
    setConfirmando(true);
    const r = await (encender ? activar() : desactivar());
    setConfirmando(false);
    if (r === 'ok') {
      toast.ok(encender ? 'Bloqueo activado' : 'Bloqueo desactivado');
    } else if (r === 'sin-configurar') {
      Alert.alert(
        'Biometría no disponible',
        'Revisa en los ajustes del teléfono que tengas Face ID o huella configurados y que Ruédalo tenga permiso para usarlos.',
      );
    }
  };

  return (
    <Screen>
      <Row jc="space-between" ai="center" px="$lg" pb="$md" style={{ paddingTop: insets.top + 12 }}>
        <IconBtn
          icon={<Icon name="chevL" color={c.ink} size={20} />}
          onPress={() => navigation.goBack()}
        />
        <Txt font="display" fos={18}>
          Seguridad
        </Txt>
        <Box w={36} />
      </Row>

      <Scroll
        contentContainerStyle={{ paddingBottom: 48, gap: 18 }}
        showsVerticalScrollIndicator={false}
      >
        <Col gap="$sm">
          <SectionHead>Acceso</SectionHead>
          <Box px="$lg">
            <Card padded={false}>
              {/* Mismo trámite que "¿Olvidaste tu contraseña?", con el correo
                  de la sesión ya puesto: el código por correo es la prueba de
                  que quien cambia la contraseña controla la cuenta, sepa o no
                  la actual. */}
              <Touchable
                onPress={() => navigation.navigate('ForgotPassword', { email })}
                fd="row"
                ai="center"
                gap="$md"
                px="$lg"
                py={14}
                pressStyle={{ bg: '$bg2' }}
                borderBottomWidth={1}
                borderBottomColor="$line2"
              >
                <Box h={32} w={32} ai="center" jc="center" br={10} bg="$accentSoft">
                  <Icon name="shield" color={c.accent} size={18} />
                </Box>
                <Txt f={1} font="semi" fos={14}>Cambiar contraseña</Txt>
                <Icon name="chevR" color={c.muted2} size={20} />
              </Touchable>
              <Row
                ai="center"
                gap="$md"
                px="$lg"
                py={14}
              >
                <Box h={32} w={32} ai="center" jc="center" br={10} bg="$accentSoft">
                  <Icon name="eye" color={c.accent} size={18} />
                </Box>
                <Col f={1}>
                  <Txt font="semi" fos={14}>Bloqueo con biometría</Txt>
                  <Txt fos={13} tone="muted">Pide Face ID o huella al abrir la app</Txt>
                </Col>
                <Switch
                  value={bloqueo}
                  onValueChange={(v) => void cambiarBloqueo(v)}
                  disabled={confirmando}
                  trackColor={{ false: c.line, true: c.accent }}
                />
              </Row>
            </Card>
          </Box>
        </Col>

        <Col gap="$sm">
          <SectionHead>Cuenta</SectionHead>
          <Box px="$lg">
            <Card padded={false}>
              <Touchable
                onPress={() => navigation.navigate('DeleteAccount')}
                fd="row"
                ai="center"
                gap="$md"
                px="$lg"
                py={14}
                pressStyle={{ bg: '$dangerSoft' }}
              >
                <Box h={32} w={32} ai="center" jc="center" br={10} bg="rgba(239,68,68,0.1)">
                  <Icon name="trash" color={c.danger} size={18} />
                </Box>
                <Txt f={1} font="semi" fos={14} tone="danger">Eliminar cuenta</Txt>
                <Icon name="chevR" color={c.muted2} size={20} />
              </Touchable>
            </Card>
          </Box>
        </Col>
      </Scroll>
    </Screen>
  );
}
