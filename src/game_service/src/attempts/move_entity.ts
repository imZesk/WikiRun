import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'move' })
export class move_entity {
  @PrimaryColumn('uuid')
  attempt_id: string;

  @PrimaryColumn('int')
  sequence: number;

  @Column({ type: 'uuid', unique: true })
  request_id: string;

  @Column({ type: 'varchar', length: 512 })
  from_title: string;

  // canonical title (redirects resolved by knowledge_service)
  @Column({ type: 'varchar', length: 512 })
  to_title: string;

  // display title reported by knowledge_service, so routes render without extra lookups
  @Column({ type: 'varchar', length: 1024 })
  to_display_title: string;

  @Column({ type: 'timestamptz' })
  accepted_at: Date;
}
