// Correos de la cuenta en sí (hoy, solo el de cuenta eliminada).
//
// Mismo criterio que password-reset.mails.ts: nada escrito por el usuario,
// ni su nombre, así el HTML no necesita escapar nada.
import type { Correo } from '../mail/domain/mail-sender';

export function correoCuentaEliminada(para: string): Correo {
  return {
    para,
    asunto: 'Tu cuenta de Ruédalo fue eliminada',
    texto: [
      'Tu cuenta de Ruédalo y todos sus datos —vehículos e historial de',
      'cambios de aceite— se acaban de eliminar. No se pueden recuperar.',
      '',
      'Si fuiste tú, no tienes que hacer nada más. Gracias por usar Ruédalo.',
      '',
      'Si NO fuiste tú, alguien entró a tu cuenta con tu contraseña. Si usas',
      'esa misma contraseña en otros servicios, cámbiala ahí cuanto antes.',
    ].join('\n'),
  };
}
