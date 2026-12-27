import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { MatchesField } from '../../common/matches-field.decorator.js';

export class CreateUserDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName: string;

  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsString()
  @MinLength(12)
  @MaxLength(72)
  password: string;

  @IsString()
  @MatchesField('password')
  confirmPassword: string;
}
