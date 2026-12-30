import { IsString, MaxLength, MinLength } from 'class-validator';
import { AdminEmailDto } from './admin-email.dto.js';

export class SetupAdminDto extends AdminEmailDto {
  @IsString()
  @MinLength(12)
  @MaxLength(72)
  password: string;
}
