import { IsString, MaxLength, MinLength } from 'class-validator';
import { AdminEmailDto } from './admin-email.dto.js';

export class AdminLoginDto extends AdminEmailDto {
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  password: string;
}
