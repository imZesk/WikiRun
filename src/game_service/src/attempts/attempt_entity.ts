import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { game_mode } from '../challenges/challenge_entity.js';

export type attempt_status = 'active' | 'won' | 'lost' | 'expired' | 'abandoned';
export const ATTEMPT_STATUSES: attempt_status[] = ['active', 'won', 'lost', 'expired', 'abandoned'];

@Entity({ name: 'attempt' })
export class attempt_entity {
  @PrimaryColumn('uuid')
  attempt_id: string;

  @Column('uuid')
  user_id: string;

  @Column('uuid')
  challenge_id: string;

  @Column({ type: 'varchar', length: 16 })
  mode: game_mode;

  // canonical title of the article the player is currently on
  @Column({ type: 'varchar', length: 512 })
  current_title: string;

  @Column({ type: 'varchar', length: 16 })
  status: attempt_status;

  @Column({ type: 'timestamptz' })
  started_at: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finished_at: Date | null;

  @Column({ type: 'int', nullable: true })
  elapsed_ms: number | null;

  @Column({ type: 'int', default: 0 })
  hops: number;

  @Column({ type: 'int', nullable: true })
  score: number | null;

  @Column({ type: 'int', default: 0 })
  version: number;

  // hints served for this attempt (practice only), reported to social_service
  @Column({ type: 'int', default: 0 })
  hints_used: number;
}
