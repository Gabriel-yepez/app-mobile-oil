import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class DeleteAccountDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 72,
    example: 'Clave#2026',
    description:
      'La contraseña actual de la cuenta. Se pide aunque la sesión sea ' +
      'válida: un teléfono desbloqueado en manos ajenas no debe bastar para ' +
      'borrarlo todo. Solo se acota el largo; si no coincide, 401.',
  })
  @IsString()
  @Length(1, 72)
  password!: string;
}
