import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'app_user' })
export class app_user_entity {
  @PrimaryColumn('uuid')
  user_id: string;

  @Column({ type: 'varchar', length: 20, unique: true })
  nickname: string;

  @Column({ type: 'varchar', length: 100 })
  password_hash: string;

  // ISO 3166-1 alpha-2; null only for accounts created before v3
  @Column({ type: 'varchar', length: 2, nullable: true })
  country_code: string | null;

  // ISO 3166-2:ES autonomous community / city, only when country_code = 'ES'
  @Column({ type: 'varchar', length: 6, nullable: true })
  region_code: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
