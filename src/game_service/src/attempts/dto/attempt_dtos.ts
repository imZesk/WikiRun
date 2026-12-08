import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import type { attempt_status } from '../attempt_entity.js';

export class create_attempt_dto {
  @ApiProperty({ enum: ['daily', 'practice'] })
  @IsIn(['daily', 'practice'])
  mode: 'daily' | 'practice';
}

export class submit_move_dto {
  @ApiProperty({ description: 'title of a race-valid link in the current article (data-wr_target); spaces or underscores', example: 'Mojang Studios' })
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  @Matches(/\S/, { message: 'to_title must not be blank' })
  to_title: string;

  @ApiProperty({ description: 'client-generated UUID; retries with the same value never double-apply' })
  @IsUUID()
  request_id: string;

  @ApiProperty({ description: 'attempt_state.version the client is acting on' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expected_version: number;
}

export interface article_ref {
  title: string;
  display_title: string;
}

export interface article_card extends article_ref {
  description: string | null;
  extract: string | null;
  thumbnail_url: string | null;
}

export interface attempt_state {
  attempt_id: string;
  mode: 'daily' | 'practice';
  status: attempt_status;
  version: number;
  hops: number;
  started_at: string;
  finished_at: string | null;
  elapsed_ms: number | null;
  remaining_ms: number;
  score: number | null;
  challenge: { challenge_id: string; utc_date: string | null; start: article_ref; target: article_card; duration_s: number };
  current: { title: string; display_title: string; revision_id: number | null };
  route: article_ref[];
}

export interface attempt_result {
  attempt_id: string;
  mode: 'daily' | 'practice';
  status: attempt_status;
  score: number;
  hops: number;
  elapsed_ms: number;
  utc_date: string;
  challenge: { challenge_id: string; start: article_ref; target: article_ref };
  route: article_ref[];
  shortest_route: article_ref[];
  shortest_hops: number;
}

export interface attempt_article {
  title: string;
  display_title: string;
  revision_id: number;
  html: string;
  source_url: string;
  license: string;
}
