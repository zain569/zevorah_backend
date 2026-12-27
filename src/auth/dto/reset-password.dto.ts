import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MatchesField } from '../../common/matches-field.decorator.js';

export class ResetPasswordDto {
  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  resetToken: string;

  @IsString()
  @MinLength(12)
  @MaxLength(72)
  newPassword: string;

  @IsString()
  @MatchesField('newPassword')
  confirmPassword: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  currentPassword: string;

  @IsString()
  @MinLength(12)
  @MaxLength(72)
  newPassword: string;

  @IsString()
  @MatchesField('newPassword')
  confirmNewPassword: string;
}
