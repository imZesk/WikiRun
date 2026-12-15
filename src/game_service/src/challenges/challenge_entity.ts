import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

// duel: an arena match (src/arena); never ranked on the daily leaderboard, never sent to social_service
export type game_mode = 'daily' | 'practice' | 'duel';

@Entity({ name: 'challenge' })
export class challenge_entity {
  @PrimaryColumn('uuid')
  challenge_id: string;

  // 'YYYY-MM-DD' for daily challenges, null for practice challenges.
  @Column({ type: 'date', nullable: true })
  utc_date: string | null;

  @Column({ type: 'varchar', length: 16 })
  mode: game_mode;

  // themed daily challenges: 'general' | 'video_games' | 'pop_culture' | 'science_nature' | 'history_geography'
  @Column({ type: 'varchar', length: 32, default: 'general' })
  theme: string;

  @Column({ type: 'varchar', length: 8 })
  wiki_lang: string;

  @Column({ type: 'varchar', length: 512 })
  start_title: string;

  @Column({ type: 'varchar', length: 512 })
  target_title: string;

  @Column({ type: 'int' })
  rules_version: number;

  @Column({ type: 'int' })
  duration_s: number;

  @Column({ type: 'int' })
  shortest_hops: number;

  // titles from start to target, inclusive
  @Column({ type: 'jsonb' })
  shortest_path: string[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
