import { useAuth } from '../auth';
import { authController } from '../../api/controllers/auth.controller';
import { tokenStorage } from '../../api/tokens';
import { ApiError } from '../../api/base';
import { limpiarDatosDeCuenta, prepararCuenta } from '../limpiarCuenta';
import { guardarDueno, leerDueno } from '../../data/local/store';

jest.mock('../../api/controllers/auth.controller');
jest.mock('../limpiarCuenta');
jest.mock('../../api/tokens', () => ({
  tokenStorage: {
    get: jest.fn(),
    save: jest.fn(),
    clear: jest.fn(),
    getUser: jest.fn(),
    saveUser: jest.fn(),
  },
}));

const api = authController as jest.Mocked<typeof authController>;
const storage = tokenStorage as jest.Mocked<typeof tokenStorage>;

const usuario = {
  id: '1',
  fullName: 'Luis Guerrero',
  cedula: 'V25481073',
  email: 'luis@correo.com',
  phone: '+58 414 528 9012',
  state: null,
  city: null,
  currency: 'BOTH' as const,
};

describe('useAuth', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    useAuth.setState({
      user: null,
      status: 'loading',
      error: null,
      confirmada: false,
      caducada: false,
    });
  });

  it('arranca en guest cuando no hay tokens guardados', async () => {
    storage.get.mockResolvedValue(null);

    await useAuth.getState().bootstrap();

    expect(useAuth.getState().status).toBe('guest');
    expect(api.me).not.toHaveBeenCalled();
  });

  it('arranca en authed y trae el usuario si hay tokens válidos', async () => {
    storage.get.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    api.me.mockResolvedValue({ user: usuario });

    await useAuth.getState().bootstrap();

    expect(useAuth.getState().status).toBe('authed');
    expect(useAuth.getState().user?.email).toBe('luis@correo.com');
  });

  // Tener el token guardado no basta: pudo ser revocado desde otro
  // dispositivo, o caducar el refresh entero.
  it('cae a guest si el token guardado ya no sirve', async () => {
    storage.get.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    api.me.mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'expiró'));

    await useAuth.getState().bootstrap();

    expect(useAuth.getState().status).toBe('guest');
    expect(storage.clear).toHaveBeenCalled();
  });

  // Encontrado probando a mano: el backend se reinició justo cuando la app
  // arrancaba, /me falló por red, y la sesión se borró aunque el token era
  // válido. En la vida real eso es abrir la app en el metro y quedarte fuera.
  // Sin perfil guardado (quien actualiza la app y la abre sin red) no hay con
  // qué pintar la cuenta, pero la credencial se conserva.
  it('ante un fallo de RED sin perfil guardado conserva los tokens', async () => {
    storage.get.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    api.me.mockRejectedValue(
      new ApiError(0, 'NETWORK_ERROR', 'No pudimos conectar.'),
    );

    await useAuth.getState().bootstrap();

    expect(useAuth.getState().status).toBe('guest');
    // Lo que importa: el token sobrevive, así que el próximo arranque con
    // conexión entra solo.
    expect(storage.clear).not.toHaveBeenCalled();
  });

  it('ante un TIMEOUT tampoco borra los tokens', async () => {
    storage.get.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    api.me.mockRejectedValue(new ApiError(0, 'TIMEOUT', 'Tardó demasiado.'));

    await useAuth.getState().bootstrap();

    expect(storage.clear).not.toHaveBeenCalled();
  });

  describe('abrir con la sesión guardada', () => {
    const sinRed = new ApiError(0, 'NETWORK_ERROR', 'No pudimos conectar.');

    beforeEach(() => {
      storage.get.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
      storage.getUser.mockResolvedValue(usuario);
    });

    it.each([
      ['sin red', sinRed],
      ['con timeout', new ApiError(0, 'TIMEOUT', 'Tardó demasiado.')],
      ['con el servidor caído', new ApiError(503, 'HTTP_ERROR', 'Caído.')],
    ])('%s entra con el perfil guardado, sin confirmar', async (_, error) => {
      api.me.mockRejectedValue(error);

      await useAuth.getState().bootstrap();

      expect(useAuth.getState()).toMatchObject({
        status: 'authed',
        user: usuario,
        confirmada: false,
      });
      expect(storage.clear).not.toHaveBeenCalled();
    });

    // Con mala cobertura /me tarda 15 s en rendirse: no se espera en blanco.
    it('entra sin esperar la respuesta del servidor', async () => {
      api.me.mockReturnValue(new Promise(() => {}));

      void useAuth.getState().bootstrap();
      await new Promise((r) => setImmediate(r));

      expect(useAuth.getState().status).toBe('authed');
    });

    it('con red confirma y guarda el perfil nuevo', async () => {
      const nuevo = { ...usuario, city: 'Caracas' };
      api.me.mockResolvedValue({ user: nuevo });

      await useAuth.getState().bootstrap();

      expect(useAuth.getState()).toMatchObject({ user: nuevo, confirmada: true });
      expect(storage.saveUser).toHaveBeenCalledWith(nuevo);
    });

    it('confirmar al volver la conexión completa la sesión', async () => {
      api.me.mockRejectedValueOnce(sinRed).mockResolvedValueOnce({ user: usuario });

      await useAuth.getState().bootstrap();
      await useAuth.getState().confirmar();

      expect(useAuth.getState()).toMatchObject({ status: 'authed', confirmada: true });
    });

    it('si el servidor la rechaza, cierra y avisa que caducó', async () => {
      api.me.mockRejectedValue(new ApiError(401, 'INVALID_TOKEN', 'no vale'));

      await useAuth.getState().bootstrap();

      expect(useAuth.getState()).toMatchObject({
        status: 'guest',
        user: null,
        caducada: true,
      });
      expect(storage.clear).toHaveBeenCalled();
    });

    it('una confirmación que llega después de cerrar sesión no la reabre', async () => {
      let responder: (r: { user: typeof usuario }) => void = () => {};
      api.me.mockReturnValue(new Promise((r) => (responder = r)));
      const arranque = useAuth.getState().bootstrap();
      await new Promise((r) => setImmediate(r));

      await useAuth.getState().signOut();
      responder({ user: usuario });
      await arranque;

      expect(useAuth.getState()).toMatchObject({ status: 'guest', user: null });
      expect(storage.saveUser).not.toHaveBeenCalled();
      // La cerró el usuario: no es una caducidad que haya que avisar.
      expect(useAuth.getState().caducada).toBe(false);
    });
  });

  // El orden es lo que importa: con los tokens nuevos ya guardados, la cola del
  // dueño anterior podría salir con la sesión del que entra.
  it.each(['signIn', 'signUp'] as const)(
    '%s prepara los datos locales antes de guardar los tokens y de entrar',
    async (accion) => {
      const respuesta = { user: usuario, accessToken: 'a', refreshToken: 'r' };
      api.login.mockResolvedValue(respuesta);
      api.register.mockResolvedValue(respuesta);
      useAuth.setState({ status: 'guest' });
      jest.mocked(prepararCuenta).mockImplementation(async () => {
        expect(storage.save).not.toHaveBeenCalled();
        expect(useAuth.getState().status).toBe('guest');
      });

      if (accion === 'signIn') await useAuth.getState().signIn('luis@correo.com', 'x');
      else await useAuth.getState().signUp({} as never);

      expect(prepararCuenta).toHaveBeenCalledWith('1');
      expect(useAuth.getState().status).toBe('authed');
    },
  );

  // Quien ya tenía la sesión abierta al actualizar no vuelve a pasar por el
  // login: sin esto, su dueño quedaría sin anotar.
  it('confirmar la sesión anota de quién son los datos', async () => {
    await guardarDueno('otro');
    storage.get.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    api.me.mockResolvedValue({ user: usuario });

    await useAuth.getState().bootstrap();

    expect(await leerDueno()).toBe('1');
    expect(limpiarDatosDeCuenta).not.toHaveBeenCalled();
  });

  it('signIn guarda el perfil para poder abrir sin red', async () => {
    api.login.mockResolvedValue({ user: usuario, accessToken: 'a', refreshToken: 'r' });

    await useAuth.getState().signIn('luis@correo.com', 'contrasena1');

    expect(storage.saveUser).toHaveBeenCalledWith(usuario);
    expect(useAuth.getState().confirmada).toBe(true);
  });

  it('signIn guarda los tokens y deja la sesión abierta', async () => {
    api.login.mockResolvedValue({ user: usuario, accessToken: 'a', refreshToken: 'r' });

    await useAuth.getState().signIn('luis@correo.com', 'contrasena1');

    expect(storage.save).toHaveBeenCalledWith({ accessToken: 'a', refreshToken: 'r' });
    expect(useAuth.getState().status).toBe('authed');
    expect(useAuth.getState().error).toBeNull();
  });

  it('signIn expone el mensaje del backend y no abre sesión', async () => {
    api.login.mockRejectedValue(
      new ApiError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.')
    );

    await expect(
      useAuth.getState().signIn('luis@correo.com', 'mala')
    ).rejects.toBeInstanceOf(ApiError);

    expect(useAuth.getState().status).toBe('guest');
    expect(useAuth.getState().error).toBe('Correo o contraseña incorrectos.');
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('signUp entra directo tras registrarse', async () => {
    api.register.mockResolvedValue({ user: usuario, accessToken: 'a', refreshToken: 'r' });

    await useAuth.getState().signUp({
      fullName: 'Luis Guerrero',
      cedula: 'V-25.481.073',
      email: 'luis@correo.com',
      phone: '+58 414 528 9012',
      state: 'Distrito Capital',
      city: 'Caracas',
      currency: 'BOTH',
      password: 'contrasena1',
    });

    expect(useAuth.getState().status).toBe('authed');
    expect(storage.save).toHaveBeenCalled();
  });

  // Si el logout del servidor falla (sin red), la sesión local igual se
  // cierra: dejar al usuario dentro porque no hubo internet sería peor.
  it('signOut limpia la sesión local aunque falle la llamada', async () => {
    storage.get.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    api.logout.mockRejectedValue(new Error('sin red'));
    useAuth.setState({ user: usuario, status: 'authed' });

    await useAuth.getState().signOut();

    expect(useAuth.getState().status).toBe('guest');
    expect(useAuth.getState().user).toBeNull();
    expect(storage.clear).toHaveBeenCalled();
  });

  it('signOut revoca el refresh en el servidor cuando hay red', async () => {
    storage.get.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    api.logout.mockResolvedValue(undefined);
    useAuth.setState({ user: usuario, status: 'authed' });

    await useAuth.getState().signOut();

    expect(api.logout).toHaveBeenCalledWith('r');
  });

  // Sin esto, el próximo que entre en el teléfono vería la flota del anterior
  // y su sesión mandaría las escrituras pendientes de otra cuenta.
  it('signOut vacía los datos de la cuenta, después de borrar los tokens', async () => {
    storage.get.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    api.logout.mockResolvedValue(undefined);
    useAuth.setState({ user: usuario, status: 'authed' });

    await useAuth.getState().signOut();

    expect(limpiarDatosDeCuenta).toHaveBeenCalledTimes(1);
    expect(storage.clear.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(limpiarDatosDeCuenta).mock.invocationCallOrder[0],
    );
  });

  describe('updateProfile', () => {
    it('manda el patch y deja el usuario que responde el servidor', async () => {
      // El servidor devuelve la ciudad NORMALIZADA, distinta de lo que se
      // mandó. Es la razón de que el store se quede con su respuesta en vez
      // de con el patch: si no, la pantalla enseñaría "caracas" hasta el
      // siguiente arranque.
      api.updateMe.mockResolvedValue({
        user: { ...usuario, city: 'Caracas' },
        message: 'Listo, tus datos quedaron actualizados.',
        changed: ['city'],
      });
      useAuth.setState({ user: usuario, status: 'authed' });

      const mensaje = await useAuth.getState().updateProfile({ city: 'caracas' });

      expect(api.updateMe).toHaveBeenCalledWith({ city: 'caracas' });
      expect(useAuth.getState().user?.city).toBe('Caracas');
      expect(mensaje).toBe('Listo, tus datos quedaron actualizados.');
    });

    // La pantalla necesita enterarse para quedarse abierta con lo escrito: si
    // el store se tragara el error, el usuario volvería atrás creyendo que
    // guardó.
    it('propaga el error y no toca el usuario', async () => {
      api.updateMe.mockRejectedValue(
        new ApiError(409, 'EMAIL_TAKEN', 'Ese correo ya tiene una cuenta.'),
      );
      useAuth.setState({ user: usuario, status: 'authed' });

      await expect(
        useAuth.getState().updateProfile({ email: 'ana@correo.com' }),
      ).rejects.toMatchObject({ code: 'EMAIL_TAKEN' });

      expect(useAuth.getState().user).toEqual(usuario);
      expect(useAuth.getState().status).toBe('authed');
    });
  });

  describe('deleteAccount', () => {
    beforeEach(() => {
      useAuth.setState({ user: usuario, status: 'authed' });
    });

    it('borra en el servidor, limpia y queda guest', async () => {
      api.deleteMe.mockResolvedValue(undefined);

      await useAuth.getState().deleteAccount('Clave#2026');

      expect(api.deleteMe).toHaveBeenCalledWith('Clave#2026');
      expect(storage.clear).toHaveBeenCalled();
      expect(limpiarDatosDeCuenta).toHaveBeenCalledTimes(1);
      expect(useAuth.getState().status).toBe('guest');
      expect(useAuth.getState().user).toBeNull();
    });

    // La pantalla necesita el error para decir "contraseña incorrecta" y
    // dejar al usuario donde estaba, con su cuenta y sus datos intactos.
    it('con contraseña incorrecta lanza y no limpia nada', async () => {
      const error = new ApiError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
      api.deleteMe.mockRejectedValue(error);

      await expect(useAuth.getState().deleteAccount('otra')).rejects.toBe(error);

      expect(storage.clear).not.toHaveBeenCalled();
      expect(limpiarDatosDeCuenta).not.toHaveBeenCalled();
      expect(useAuth.getState().status).toBe('authed');
    });

    // Pasado el 204 la cuenta ya no existe: un fallo limpiando el teléfono no
    // puede llegar a la pantalla como "no se pudo eliminar".
    it('si falla la limpieza local después de borrar, igual queda guest y no lanza', async () => {
      api.deleteMe.mockResolvedValue(undefined);
      storage.clear.mockRejectedValue(new Error('keychain roto'));

      await expect(useAuth.getState().deleteAccount('Clave#2026')).resolves.toBeUndefined();

      expect(limpiarDatosDeCuenta).toHaveBeenCalledTimes(1);
      expect(useAuth.getState().status).toBe('guest');
      expect(useAuth.getState().user).toBeNull();
    });

    // Un timeout puede llegar DESPUÉS de que el servidor borró. Al reintentar
    // responde ACCOUNT_NOT_FOUND: es el mismo resultado que se pidió, así que
    // se termina igual que un 204 en vez de mostrar un error.
    it('si la cuenta ya no existe (ACCOUNT_NOT_FOUND), limpia y queda guest', async () => {
      api.deleteMe.mockRejectedValue(
        new ApiError(401, 'ACCOUNT_NOT_FOUND', 'Tu cuenta ya no está registrada.'),
      );

      await expect(useAuth.getState().deleteAccount('Clave#2026')).resolves.toBeUndefined();

      expect(storage.clear).toHaveBeenCalled();
      expect(limpiarDatosDeCuenta).toHaveBeenCalledTimes(1);
      expect(useAuth.getState().status).toBe('guest');
    });

    // Sin red el servidor no borró nada: limpiar acá haría creer al usuario
    // que su cuenta ya no existe.
    it('sin red lanza y no limpia nada', async () => {
      api.deleteMe.mockRejectedValue(new Error('Network Error'));

      await expect(useAuth.getState().deleteAccount('Clave#2026')).rejects.toThrow(
        'Network Error',
      );

      expect(storage.clear).not.toHaveBeenCalled();
      expect(limpiarDatosDeCuenta).not.toHaveBeenCalled();
      expect(useAuth.getState().status).toBe('authed');
    });
  });
});
