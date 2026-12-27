import { IsEmail, IsString, Matches, MaxLength } from 'class-validator';

export class EmailDto {
  @IsEmail()
  @MaxLength(255)
  email: string;
}

export class VerifyResetOtpDto extends EmailDto {
  @IsString()
  @Matches(/^\d{6}$/)
  otp: string;
}

export class VerifyEmailDto {
  @IsString()
  @MaxLength(128)
  token: string;
}
