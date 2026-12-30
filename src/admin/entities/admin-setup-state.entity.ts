import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'admin_setup_state' })
export class AdminSetupState {
  @PrimaryColumn({ type: 'smallint' })
  id: number;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;
}
