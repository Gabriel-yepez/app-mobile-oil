// Eliminar cuenta — se entra desde Seguridad.
//
// Pide la contraseña aunque haya sesión: un teléfono desbloqueado en manos
// ajenas no debe bastar para borrarlo todo. Va en pantalla propia y no en un
// diálogo porque Alert.prompt solo existe en iOS.
//
// El borrado es inmediato e irreversible en el servidor. Por eso no pasa por
// la cola offline: sin red se dice y no se toca nada.
import React, { useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Box, Col, Row, Scroll, Screen, Touchable, Txt, useAppColors } from '../ui';
import { Btn, Card, Field, IconBtn, Input } from '../components/primitives';
import { Icon } from '../components/Icon';
import { useAuth } from '../store/auth';
import { toast } from '../store/toast';
import { ApiError } from '../api/base';
import { textoDeError } from '../utils/errores';
import type { RootScreenProps } from '../navigation/types';

const QUE_SE_PIERDE = [
  'Tus vehículos y su historial de cambios de aceite',
  'Tus alertas y preferencias de notificaciones',
  'Tu plan, si tienes uno activo',
];

export function DeleteAccountScreen({ navigation }: RootScreenProps<'DeleteAccount'>) {
  const insets = useSafeAreaInsets();
  const c = useAppColors();
  const deleteAccount = useAuth((s) => s.deleteAccount);

  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  // El estado de React no se actualiza a tiempo para frenar un doble toque
  // rápido; el ref sí. Dos peticiones darían un 204 y un ACCOUNT_NOT_FOUND.
  const enCurso = useRef(false);

  const eliminar = async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    setError(null);
    try {
      await deleteAccount(password);
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      toast.ok('Tu cuenta fue eliminada');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'INVALID_CREDENTIALS') {
        setError('La contraseña no es correcta.');
      } else {
        toast.error(textoDeError(e));
      }
      enCurso.current = false;
      setEnviando(false);
    }
  };

  const confirmar = () => {
    Alert.alert('¿Eliminar tu cuenta?', 'Esta acción no se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => void eliminar() },
    ]);
  };

  return (
    <Screen>
      <Row jc="space-between" ai="center" px="$lg" pb="$md" style={{ paddingTop: insets.top + 12 }}>
        <IconBtn
          icon={<Icon name="chevL" color={c.ink} size={20} />}
          onPress={() => navigation.goBack()}
        />
        <Txt font="display" fos={18}>
          Eliminar cuenta
        </Txt>
        <Box w={36} />
      </Row>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Scroll
          contentContainerStyle={{ paddingBottom: insets.bottom + 32, gap: 18 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Box px="$lg">
            <Card gap={14} p={20}>
              <Row ai="center" gap="$md">
                <Box h={40} w={40} ai="center" jc="center" br={12} bg="rgba(239,68,68,0.1)">
                  <Icon name="alert" color={c.danger} size={22} />
                </Box>
                <Txt f={1} font="semi" fos={15}>
                  Se borra todo, para siempre
                </Txt>
              </Row>

              <Col gap={8}>
                {QUE_SE_PIERDE.map((linea) => (
                  <Row key={linea} gap="$sm" ai="flex-start">
                    <Txt fos={14} tone="muted">•</Txt>
                    <Txt f={1} fos={14} tone="muted">
                      {linea}
                    </Txt>
                  </Row>
                ))}
              </Col>

              <Txt fos={13} tone="muted">
                No se puede deshacer. Si quieres conservar tu historial, expórtalo
                a PDF desde Historial antes de continuar.
              </Txt>
            </Card>
          </Box>

          <Box px="$lg">
            <Card gap={14} p={20}>
              <Field label="Tu contraseña" error={error ?? undefined}>
                <Input
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    if (error) setError(null);
                  }}
                  secureTextEntry={!showPass}
                  autoComplete="password"
                  autoCapitalize="none"
                  invalid={!!error}
                  right={
                    <Touchable onPress={() => setShowPass((v) => !v)} hitSlop={8} fade>
                      <Icon name={showPass ? 'eyeOff' : 'eye'} color={c.muted} size={20} />
                    </Touchable>
                  }
                />
              </Field>

              <Btn
                kind="danger"
                size="lg"
                icon={<Icon name="trash" color={c.dangerInk} size={20} />}
                disabled={enviando || password.length === 0}
                onPress={confirmar}
              >
                {enviando ? 'Eliminando…' : 'Eliminar mi cuenta'}
              </Btn>
            </Card>
          </Box>
        </Scroll>
      </KeyboardAvoidingView>
    </Screen>
  );
}
