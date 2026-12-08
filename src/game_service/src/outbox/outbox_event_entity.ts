import { Column, Entity, PrimaryColumn } from 'typeorm';

// Transactional outbox: rows are written in the same transaction as the state change
// and delivered to social_service by outbox_dispatcher (at-least-once, ordered by seq).
@Entity({ name: 'outbox_event' })
export class outbox_event_entity {
  @PrimaryColumn('uuid')
  event_id: string;

  // bigserial, assigned by postgres; insertion order used for delivery and replay
  @Column({ type: 'bigint', insert: false, update: false })
  seq: string;

  @Column({ type: 'varchar', length: 64 })
  event_type: string;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({ type: 'timestamptz' })
  occurred_at: Date;

  @Column({ type: 'timestamptz', insert: false, update: false })
  created_at: Date;

  @Column({ type: 'timestamptz', nullable: true })
  delivered_at: Date | null;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'timestamptz', insert: false })
  next_attempt_at: Date;

  @Column({ type: 'text', nullable: true })
  last_error: string | null;
}
