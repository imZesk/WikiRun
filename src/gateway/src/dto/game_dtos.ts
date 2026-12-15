import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

// ---------- shared pieces ----------

/** A Wikipedia article reference: canonical title (underscores or spaces) + display title. */
export class article_ref {
  @ApiProperty({ example: 'Albert Einstein', description: 'Canonical English Wikipedia title (redirects resolved)' })
  title: string;

  @ApiProperty({ example: 'Albert Einstein', description: 'Title as Wikipedia displays it' })
  display_title: string;
}

/** Article reference with the short summary used on cards and in the target tab. */
export class article_summary extends article_ref {
  @ApiPropertyOptional({ example: 'German-born theoretical physicist (1879–1955)', nullable: true })
  description: string | null;

  @ApiPropertyOptional({
    example: 'Albert Einstein was a German-born theoretical physicist who is best known for developing the theory of relativity.',
    nullable: true,
  })
  extract: string | null;

  @ApiPropertyOptional({
    example: 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d3/Albert_Einstein_Head.jpg/320px-Albert_Einstein_Head.jpg',
    nullable: true,
  })
  thumbnail_url: string | null;
}

/** The article the player is currently on, pinned to one revision for the race date. */
export class current_article_ref extends article_ref {
  @ApiProperty({ example: 1260000000, description: 'Pinned Wikipedia revision id' })
  revision_id: number;
}

// ---------- themes ----------

/** Static theme catalog of the daily challenges (same ids in every service, display order). */
export const theme_ids = ['general', 'video_games', 'pop_culture', 'science_nature', 'history_geography'] as const;
export const theme_message = `theme must be one of: ${theme_ids.join(', ')}`;

export class theme_item {
  @ApiProperty({ enum: theme_ids, example: 'video_games' })
  theme: string;

  @ApiProperty({ example: 'Video games' })
  label: string;

  @ApiProperty({ example: 'Consoles, studios, characters and the games themselves' })
  description: string;
}

export class themes_response {
  @ApiProperty({ type: [theme_item] })
  items: theme_item[];
}

export class theme_query {
  @ApiPropertyOptional({ enum: theme_ids, default: 'general' })
  @IsOptional()
  @IsIn(theme_ids as unknown as string[], { message: theme_message })
  theme?: string;
}

// ---------- challenges ----------

export class today_challenge_response {
  @ApiProperty({ format: 'uuid' })
  challenge_id: string;

  @ApiProperty({ format: 'date', example: '2026-12-01' })
  utc_date: string;

  @ApiProperty({ enum: theme_ids, example: 'general' })
  theme: string;

  @ApiProperty({ example: 'General' })
  theme_label: string;

  @ApiProperty({ type: article_summary })
  start: article_summary;

  @ApiProperty({ type: article_summary })
  target: article_summary;

  @ApiProperty({ example: 300 })
  duration_s: number;

  @ApiProperty({ example: 2 })
  rules_version: number;

  @ApiPropertyOptional({ description: 'Only meaningful when the request carries a valid token' })
  already_played?: boolean;

  @ApiProperty({ format: 'uuid', nullable: true, description: "the caller's attempt on this daily, if any" })
  attempt_id: string | null;
}

export class today_all_item extends today_challenge_response {
  @ApiProperty({ enum: ['active', 'won', 'lost', 'expired', 'abandoned'], nullable: true, description: 'null when anonymous or not played yet' })
  my_status: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  my_attempt_id: string | null;

  @ApiProperty({ example: 12, description: 'players who finished this daily (won or ran out of time)' })
  finishers_count: number;
}

export class today_all_response {
  @ApiProperty({ format: 'date', example: '2026-12-02' })
  utc_date: string;

  @ApiProperty({ type: [today_all_item], description: 'one item per theme, catalog order' })
  items: today_all_item[];
}

// ---------- attempts ----------

export const attempt_modes = ['daily', 'practice'] as const;
export const attempt_statuses = ['active', 'won', 'lost', 'expired', 'abandoned'] as const;

export class create_attempt_request {
  @ApiProperty({ enum: attempt_modes, example: 'daily' })
  @IsIn(attempt_modes as unknown as string[])
  mode: (typeof attempt_modes)[number];

  @ApiPropertyOptional({
    enum: theme_ids,
    default: 'general',
    description: "daily: which of today's themed dailies (one ranked attempt per theme); practice: random verified pair of that theme",
  })
  @IsOptional()
  @IsIn(theme_ids as unknown as string[], { message: theme_message })
  theme?: string;
}

export class submit_move_request {
  @ApiProperty({
    example: 'Theory_of_relativity',
    description: 'Target article of a race-valid link inside the current article (the data-wr_target of a .wr_link)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  to_title: string;

  @ApiProperty({ format: 'uuid', description: 'Client-generated UUID; resending the same request_id never applies the move twice' })
  @IsUUID()
  request_id: string;

  @ApiProperty({ example: 0, description: 'attempt_state.version the client based this move on (optimistic concurrency)' })
  @IsInt()
  @Min(0)
  expected_version: number;
}

export class attempt_challenge_summary {
  @ApiProperty({ format: 'uuid' })
  challenge_id: string;

  @ApiProperty({ type: article_ref })
  start: article_ref;

  @ApiProperty({ type: article_summary })
  target: article_summary;

  @ApiProperty({ example: 300 })
  duration_s: number;
}

export class attempt_state {
  @ApiProperty({ format: 'uuid' })
  attempt_id: string;

  @ApiProperty({ enum: attempt_modes })
  mode: string;

  @ApiProperty({ enum: theme_ids })
  theme: string;

  @ApiProperty({ example: 'Video games' })
  theme_label: string;

  @ApiProperty({ enum: attempt_statuses })
  status: string;

  @ApiProperty({ example: 0 })
  version: number;

  @ApiProperty({ example: 0 })
  hops: number;

  @ApiProperty({ format: 'date-time' })
  started_at: string;

  @ApiProperty({ example: 294000, description: 'Server-side remaining time in milliseconds' })
  remaining_ms: number;

  @ApiProperty({ type: Number, nullable: true, description: 'null while active' })
  score: number | null;

  @ApiProperty({ type: attempt_challenge_summary })
  challenge: attempt_challenge_summary;

  @ApiProperty({ type: current_article_ref })
  current: current_article_ref;

  @ApiProperty({ type: [article_ref], description: 'Articles visited so far, start first' })
  route: article_ref[];
}

export class attempt_article_response {
  @ApiProperty({ example: 'Albert Einstein' })
  title: string;

  @ApiProperty({ example: 'Albert Einstein' })
  display_title: string;

  @ApiProperty({ example: 1260000000 })
  revision_id: number;

  @ApiProperty({
    example: '<section><p><a class="wr_link" href="#/wiki/Physics" data-wr_target="Physics">physicist</a> ...</p></section>',
    description:
      'Sanitised Parsoid HTML of the full article. Race-valid links are <a class="wr_link" data-wr_target="...">; inert links are <span class="wr_inert" title="reason">.',
  })
  html: string;

  @ApiProperty({ example: 'https://en.wikipedia.org/w/index.php?title=Albert_Einstein&oldid=1260000000' })
  source_url: string;

  @ApiProperty({ example: 'CC BY-SA 4.0' })
  license: string;
}

export class attempt_result {
  @ApiProperty({ format: 'uuid' })
  attempt_id: string;

  @ApiProperty({ enum: theme_ids })
  theme: string;

  @ApiProperty({ example: 'General' })
  theme_label: string;

  @ApiProperty({ enum: ['won', 'lost', 'expired', 'abandoned'] })
  status: string;

  @ApiProperty({ example: 656 })
  score: number;

  @ApiProperty({ example: 5 })
  hops: number;

  @ApiProperty({ example: 94000 })
  elapsed_ms: number;

  @ApiProperty({ type: [article_ref] })
  route: article_ref[];

  @ApiProperty({ type: [article_ref] })
  shortest_route: article_ref[];

  @ApiProperty({ example: 3 })
  shortest_hops: number;
}

export class hint_response {
  @ApiProperty({ example: 'Look at the section about his scientific career: one of the fields mentioned there leads closer.' })
  hint_text: string;

  @ApiProperty({ enum: ['llm', 'heuristic'] })
  source: string;
}

// ---------- leaderboard ----------

export class leaderboard_item {
  @ApiProperty({ example: 1 })
  rank: number;

  @ApiProperty({ format: 'uuid', description: 'attempt to open with GET /api/replays/{attempt_id}' })
  attempt_id: string;

  @ApiProperty({ example: 'marco_runner' })
  nickname: string;

  @ApiProperty({ example: 656 })
  score: number;

  @ApiProperty({ example: 5 })
  hops: number;

  @ApiProperty({ example: 94000 })
  elapsed_ms: number;
}

export class leaderboard_response {
  @ApiProperty({ format: 'uuid', nullable: true })
  challenge_id: string | null;

  @ApiProperty({ enum: theme_ids })
  theme: string;

  @ApiProperty({ example: 'General' })
  theme_label: string;

  @ApiProperty({ type: [leaderboard_item] })
  items: leaderboard_item[];
}

// ---------- history ----------

export class history_item {
  @ApiProperty({ format: 'uuid' })
  attempt_id: string;

  @ApiProperty({ enum: attempt_modes })
  mode: string;

  @ApiProperty({ enum: theme_ids })
  theme: string;

  @ApiProperty({ example: 'General' })
  theme_label: string;

  @ApiProperty({ enum: attempt_statuses })
  status: string;

  @ApiProperty({ type: Number, nullable: true })
  score: number | null;

  @ApiProperty({ example: 5 })
  hops: number;

  @ApiProperty({ format: 'date', nullable: true, example: '2026-12-01' })
  utc_date: string | null;

  @ApiProperty({ example: 'Albert Einstein' })
  start_title: string;

  @ApiProperty({ example: 'Japan' })
  target_title: string;

  @ApiProperty({ format: 'date-time' })
  started_at: string;
}

export class history_response {
  @ApiProperty({ type: [history_item] })
  items: history_item[];
}

// ---------- replays ----------

export class replay_player {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({ example: 'marco' })
  nickname: string;
}

export class replay_step {
  @ApiProperty({ example: 1, description: '1-based click number' })
  sequence: number;

  @ApiProperty({ example: 'Pac-Man' })
  from_title: string;

  @ApiProperty({ example: 'Germany', description: 'canonical title of the clicked article' })
  to_title: string;

  @ApiProperty({ example: 'Germany', description: 'display title (may contain <i>/<b>)' })
  display_title: string;

  @ApiProperty({ example: 1589, description: 'accepted_at - started_at in milliseconds' })
  offset_ms: number;
}

export class replay_challenge {
  @ApiProperty({ format: 'uuid' })
  challenge_id: string;

  @ApiProperty({ type: article_ref })
  start: article_ref;

  @ApiProperty({ type: article_ref })
  target: article_ref;
}

export class replay_response {
  @ApiProperty({ format: 'uuid' })
  attempt_id: string;

  @ApiProperty({ enum: attempt_modes })
  mode: string;

  @ApiProperty({ enum: theme_ids })
  theme: string;

  @ApiProperty({ example: 'General' })
  theme_label: string;

  @ApiProperty({ enum: attempt_statuses.filter((status) => status !== 'active'), description: 'only finished attempts have a replay' })
  status: string;

  @ApiProperty({ example: 844 })
  score: number;

  @ApiProperty({ example: 3 })
  hops: number;

  @ApiProperty({ example: 5900 })
  elapsed_ms: number;

  @ApiProperty({ example: '2026-12-02', description: 'pin date of the articles (daily date or practice start date)' })
  utc_date: string;

  @ApiProperty({ format: 'date-time' })
  started_at: string;

  @ApiProperty({ format: 'date-time', nullable: true })
  finished_at: string | null;

  @ApiProperty({ type: replay_player })
  player: replay_player;

  @ApiProperty({ type: replay_challenge })
  challenge: replay_challenge;

  @ApiProperty({ type: [replay_step] })
  steps: replay_step[];

  @ApiProperty({ type: [article_ref] })
  shortest_route: article_ref[];

  @ApiProperty({ example: 2 })
  shortest_hops: number;
}
