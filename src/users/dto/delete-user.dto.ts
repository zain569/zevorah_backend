import { Equals } from 'class-validator';

export class DeleteUserDto {
  @Equals(true)
  confirm: boolean;
}
