import { IsIn } from 'class-validator';
import { AccountStatus } from '../entities/user.entity.js';

export class UpdateAccountStatusDto {
  @IsIn(Object.values(AccountStatus))
  accountStatus: AccountStatus;
}
