import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { attempt_status } from '../attempts/attempt_entity.js';
import type { article_ref } from '../attempts/dto/attempt_dtos.js';

export class replay_article_query_dto {
  @ApiProperty({ description: 'an article of the replayed route (the start or any clicked title)', example: 'Mojang Studios' })
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  @Matches(/\S/, { message: 'title must not be blank' })
  title: string;
}

export interface replay_step {
  sequence: number;
  from_title: string;
  to_title: string;
  display_title: string;
  /** accepted_at - started_at, in milliseconds */
  offset_ms: number;
}

export interface replay {
  attempt_id: string;
  mode: 'daily' | 'practice' | 'duel';
  theme: string;
  theme_label: string;
  status: attempt_status;
  score: number;
  hops: number;
  elapsed_ms: number;
  utc_date: string;
  started_at: string;
  finished_at: string | null;
  player: { user_id: string; nickname: string };
  challenge: { challenge_id: string; start: article_ref; target: article_ref };
  steps: replay_step[];
  shortest_route: article_ref[];
  shortest_hops: number;
}
