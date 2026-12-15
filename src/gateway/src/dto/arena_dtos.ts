import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { article_summary, theme_ids, theme_message } from './game_dtos.js';

// Arena: 1v1 ranked races (game_service src/arena). Shapes follow the arena spec v1.

export const arena_rank_ids = ['unranked', 'stub', 'start', 'c_class', 'b_class', 'good', 'a_class', 'featured'] as const;
export const arena_proximities = ['far', 'two_clicks', 'one_click', 'arrived'] as const;
export const arena_results = ['win', 'loss', 'draw'] as const;
/** 'cancelled' = no contest (forfeit during the countdown or before anybody clicked): draw, delta 0, rated false */
export const arena_reasons = ['arrived', 'time', 'forfeit', 'draw', 'cancelled'] as const;

export class arena_queue_request {
  @ApiPropertyOptional({ enum: theme_ids, nullable: true, description: 'null or absent = any theme' })
  @IsOptional()
  @IsIn(theme_ids as unknown as string[], { message: theme_message })
  theme?: string | null;
}

export class arena_leaderboard_query {
  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class arena_history_query {
  @ApiPropertyOptional({ example: 'marco', description: "Player; defaults to the caller's own history when a token is sent" })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9_]+$/, { message: 'nickname must be letters, digits or underscores' })
  nickname?: string;

  @ApiPropertyOptional({ default: 20, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class arena_queue_state {
  @ApiProperty({ enum: ['idle', 'searching', 'matched'] })
  status: string;

  @ApiPropertyOptional({ format: 'date-time' })
  joined_at?: string;

  @ApiPropertyOptional({ example: 7 })
  waited_s?: number;

  @ApiProperty({ description: 'true after 20 s in the queue: offer a match against WikiBot' })
  bot_offer: boolean;

  @ApiProperty({ example: 3 })
  players_searching: number;

  @ApiPropertyOptional({ format: 'uuid', description: 'set when status is matched' })
  match_id?: string;
}

export class arena_rank_view {
  @ApiProperty({ enum: arena_rank_ids, example: 'b_class' })
  rank_id: string;

  @ApiProperty({ example: 'B-class', description: 'class label, or "Placement 2/5" while unranked' })
  label: string;

  @ApiProperty({ example: 1287, description: 'max(0, round(rating - 2*rd))' })
  display_rating: number;

  @ApiProperty({ example: 0 })
  placement_left: number;

  @ApiPropertyOptional({ nullable: true, example: null, description: '#1..#100 for Featured players' })
  featured_position: number | null;
}

export class arena_player_view {
  @ApiProperty({ enum: [0, 1] })
  slot: number;

  @ApiProperty({ enum: ['human', 'bot'], description: 'bot = WikiBot, always labelled as an AI' })
  kind: string;

  @ApiProperty({ example: 'marco' })
  nickname: string;

  @ApiProperty({ example: 'Marco' })
  display_name: string;

  @ApiPropertyOptional({ nullable: true, example: '/media/abc.webp' })
  avatar_url: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'blue' })
  accent: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'ES' })
  country: string | null;

  @ApiProperty({ type: arena_rank_view })
  rank: arena_rank_view;

  @ApiProperty({ example: 3 })
  clicks: number;

  @ApiProperty({ enum: arena_proximities })
  proximity: string;

  @ApiPropertyOptional({ nullable: true, format: 'date-time' })
  arrived_at: string | null;

  @ApiProperty()
  is_me: boolean;
}

export class arena_route {
  @ApiProperty({ enum: [0, 1] })
  slot: number;

  @ApiProperty({ type: [String], example: ['Minecraft', 'Nintendo Switch', 'Japan'] })
  titles: string[];
}

export class arena_match_result {
  @ApiPropertyOptional({ enum: [0, 1], nullable: true })
  winner_slot: number | null;

  @ApiProperty({ enum: arena_reasons })
  reason: string;

  @ApiProperty({ enum: arena_results })
  my_result: string;

  @ApiProperty({ example: 18 })
  my_delta: number;

  @ApiProperty({ description: 'false: no rating change (WikiBot match over the daily cap of 20, or a no contest); my_delta is 0' })
  rated: boolean;

  @ApiProperty({ type: arena_rank_view })
  my_rank_before: arena_rank_view;

  @ApiProperty({ type: arena_rank_view })
  my_rank_after: arena_rank_view;

  @ApiProperty({ type: [arena_route] })
  routes: arena_route[];
}

export class arena_match_state {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: ['human', 'bot'] })
  kind: string;

  @ApiProperty({ enum: ['countdown', 'live', 'finished'] })
  status: string;

  @ApiPropertyOptional({ enum: theme_ids, nullable: true })
  theme: string | null;

  @ApiProperty({ format: 'date-time', description: 'server clock, for the client offset' })
  server_now: string;

  @ApiProperty({ description: 'false: this match will not change ratings (WikiBot over the daily cap, or ended as a no contest)' })
  rated: boolean;

  @ApiProperty({ format: 'date-time' })
  starts_at: string;

  @ApiProperty({ format: 'date-time' })
  ends_at: string;

  @ApiProperty({ type: article_summary })
  start: article_summary;

  @ApiProperty({ type: article_summary })
  target: article_summary;

  @ApiPropertyOptional({ nullable: true, example: 3 })
  shortest_hops: number | null;

  @ApiPropertyOptional({ nullable: true, format: 'uuid', description: 'duel attempt: use the regular attempt endpoints for article and moves' })
  my_attempt_id: string | null;

  @ApiProperty({ type: [arena_player_view] })
  players: arena_player_view[];

  @ApiPropertyOptional({ type: arena_match_result, nullable: true })
  result: arena_match_result | null;
}

export class arena_profile {
  @ApiProperty({ example: 'marco' })
  nickname: string;

  @ApiProperty({ type: arena_rank_view })
  rank: arena_rank_view;

  @ApiProperty() games: number;
  @ApiProperty() wins: number;
  @ApiProperty() losses: number;
  @ApiProperty() draws: number;

  @ApiProperty({ example: 0.5714 })
  win_rate: number;

  @ApiProperty({ example: 1312 })
  best_display_rating: number;

  @ApiProperty({ enum: arena_results, isArray: true, description: 'most recent first' })
  recent: string[];
}

export class arena_leaderboard_row {
  @ApiProperty({ example: 1 }) position: number;
  @ApiProperty({ example: 'marco' }) nickname: string;
  @ApiProperty({ example: 'Marco' }) display_name: string;
  @ApiPropertyOptional({ nullable: true }) avatar_url: string | null;
  @ApiPropertyOptional({ nullable: true }) accent: string | null;
  @ApiPropertyOptional({ nullable: true }) country: string | null;
  @ApiProperty({ type: arena_rank_view }) rank: arena_rank_view;
  @ApiProperty() games: number;
  @ApiProperty() wins: number;
}

export class arena_leaderboard_response {
  @ApiProperty({ type: [arena_leaderboard_row] })
  items: arena_leaderboard_row[];
}

export class arena_opponent {
  @ApiProperty({ example: 'wikibot' }) nickname: string;
  @ApiProperty({ example: 'WikiBot' }) display_name: string;
  @ApiPropertyOptional({ nullable: true, example: '/images/wikibot.svg' }) avatar_url: string | null;
  @ApiProperty({ enum: ['human', 'bot'] }) kind: string;
}

export class arena_history_row {
  @ApiProperty({ format: 'uuid' }) match_id: string;
  @ApiProperty({ format: 'date-time' }) finished_at: string;
  @ApiProperty({ enum: ['human', 'bot'] }) kind: string;
  @ApiProperty({ type: arena_opponent }) opponent: arena_opponent;
  @ApiProperty({ enum: arena_results }) result: string;
  @ApiProperty({ example: -12 }) delta: number;
  @ApiProperty() clicks: number;
  @ApiProperty({ description: 'true for one of the first five (placement) matches: delta is not meaningful yet' }) placement: boolean;
  @ApiProperty({ description: 'false: unrated (delta 0)' }) rated: boolean;
  @ApiPropertyOptional({ enum: arena_reasons, nullable: true }) reason: string | null;
  @ApiProperty() opponent_clicks: number;
  @ApiProperty({ example: 'Minecraft' }) start_title: string;
  @ApiProperty({ example: 'Japan' }) target_title: string;
}

export class arena_history_response {
  @ApiProperty({ type: [arena_history_row] })
  items: arena_history_row[];
}

export class arena_replay_move {
  @ApiProperty() seq: number;
  @ApiProperty() from_title: string;
  @ApiProperty() to_title: string;
  @ApiProperty({ description: 'milliseconds after starts_at' }) offset_ms: number;
  @ApiPropertyOptional({ description: "WikiBot's reason (bot moves only)" }) reason?: string;
}

export class arena_replay_player {
  @ApiProperty({ enum: [0, 1] }) slot: number;
  @ApiProperty({ enum: ['human', 'bot'] }) kind: string;
  @ApiProperty() nickname: string;
  @ApiProperty() display_name: string;
  @ApiPropertyOptional({ nullable: true }) avatar_url: string | null;
  @ApiProperty({ enum: arena_results }) result: string;
  @ApiProperty({ type: [arena_replay_move] }) moves: arena_replay_move[];
}

export class arena_replay {
  @ApiProperty({ format: 'uuid' }) match_id: string;
  @ApiProperty({ enum: ['human', 'bot'] }) kind: string;
  @ApiProperty({ type: article_summary }) start: article_summary;
  @ApiProperty({ type: article_summary }) target: article_summary;
  @ApiProperty({ format: 'date-time' }) starts_at: string;
  @ApiProperty({ type: [arena_replay_player] }) players: arena_replay_player[];
}
