import * as LocalAuthentication from 'expo-local-authentication';
import { hayBiometria, pedirBiometria } from '../biometria';

jest.mock('expo-local-authentication', () => ({
  authenticateAsync: jest.fn(),
  hasHardwareAsync: jest.fn(),
  isEnrolledAsync: jest.fn(),
}));
const api = LocalAuthentication as jest.Mocked<typeof LocalAuthentication>;

describe('pedirBiometria', () => {
  it('ok cuando el sistema lo confirma', async () => {
    api.authenticateAsync.mockResolvedValue({ success: true });
    expect(await pedirBiometria('x')).toBe('ok');
  });

  it.each([
    ['user_cancel', 'no'],
    ['lockout', 'no'],
    ['not_enrolled', 'sin-configurar'],
    ['passcode_not_set', 'sin-configurar'],
  ] as const)('%s → %s', async (error, esperado) => {
    api.authenticateAsync.mockResolvedValue({ success: false, error });
    expect(await pedirBiometria('x')).toBe(esperado);
  });

  it('si el módulo nativo revienta, no deja pasar', async () => {
    api.authenticateAsync.mockRejectedValue(new Error('nativo'));
    expect(await pedirBiometria('x')).toBe('no');
  });
});

describe('hayBiometria', () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
  ])('hardware=%s, registrada=%s → %s', async (hw, reg, esperado) => {
    api.hasHardwareAsync.mockResolvedValue(hw);
    api.isEnrolledAsync.mockResolvedValue(reg);
    expect(await hayBiometria()).toBe(esperado);
  });
});
