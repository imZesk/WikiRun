import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { theme_ids } from './game_dtos.js';

// Swagger DTOs for the social API (served by social_service, proxied by the gateway).
// Response classes document the contract; request classes are also validated here before forwarding.

// mirrors social_service app/data/medals.json accent_palette (social_service is authoritative)
export const ACCENT_COLORS = ['blue', 'sky', 'teal', 'green', 'lime', 'amber', 'orange', 'red', 'rose', 'pink', 'violet', 'indigo', 'slate'] as const;
export const PLAYER_SORTS = ['xp', 'streak', 'recent'] as const;
export const MEDAL_KINDS = ['country', 'region', 'verified', 'level', 'achievement', 'streak'] as const;
export const ACHIEVEMENT_TIERS = ['bronze', 'silver', 'gold'] as const;

// ---------- geo ----------

export class geo_country {
  @ApiProperty({ example: 'ES' }) code: string;
  @ApiProperty({ example: 'Spain' }) name_en: string;
  @ApiProperty({ example: 'España' }) name_es: string;
  @ApiProperty({ example: '/flags/countries/4x3/es.svg' }) flag_url: string;
}

export class geo_countries_response {
  @ApiProperty({ type: [geo_country] }) items: geo_country[];
}

export class geo_region {
  @ApiProperty({ example: 'ES-CE' }) code: string;
  @ApiProperty({ example: 'Ceuta' }) name: string;
  @ApiProperty({ example: '/flags/regions/es/es-ce.svg' }) flag_url: string;
}

export class geo_regions_response {
  @ApiProperty({ example: 'ES' }) country_code: string;
  @ApiProperty({ description: 'true when registration requires a region for this country (only ES)' }) required: boolean;
  @ApiProperty({ type: [geo_region] }) items: geo_region[];
}

export class country_ref {
  @ApiProperty({ example: 'ES' }) code: string;
  @ApiProperty({ example: 'Spain' }) name: string;
  @ApiProperty({ example: '/flags/countries/4x3/es.svg' }) flag_url: string;
}

// ---------- medals / achievements ----------

export class medal {
  @ApiProperty({ example: 'region_es-ce' }) medal_id: string;
  @ApiProperty({ enum: MEDAL_KINDS }) kind: string;
  @ApiProperty({ example: 'Ceuta' }) label: string;
  @ApiProperty({ example: '/flags/regions/es/es-ce.svg' }) icon_url: string;
  @ApiPropertyOptional({ enum: ACHIEVEMENT_TIERS }) tier?: string;
  @ApiPropertyOptional({ example: 7, description: 'Level number or streak threshold' }) value?: number;
}

export class medals_catalog_response {
  @ApiProperty({ type: [medal], description: 'Every medal that can appear in a MEDALS row (flags are listed via /api/geo)' })
  items: medal[];
}

export class achievement {
  @ApiProperty({ example: 'streak_7' }) achievement_id: string;
  @ApiProperty({ example: 'On fire' }) name: string;
  @ApiProperty({ example: 'Complete the daily race 7 days in a row' }) description: string;
  @ApiProperty({ enum: ACHIEVEMENT_TIERS }) tier: string;
  @ApiProperty({ example: 100 }) xp: number;
  @ApiProperty({ example: '/medals/streak_7.svg' }) icon_url: string;
  @ApiProperty({ example: 'achievement_streak_7' }) medal_id: string;
  @ApiPropertyOptional({ example: 7 }) target?: number;
}

export class achievements_catalog_response {
  @ApiProperty({ example: { bronze: 50, silver: 100, gold: 250 } }) tiers: Record<string, number>;
  @ApiProperty({ type: [achievement] }) items: achievement[];
}

export class player_achievement extends achievement {
  @ApiProperty() unlocked: boolean;
  @ApiProperty({ format: 'date-time', nullable: true }) unlocked_at: string | null;
  @ApiProperty({ example: 4 }) progress: number;
}

export class player_achievements_response {
  @ApiProperty({ example: 'marco' }) nickname: string;
  @ApiProperty({ example: 5 }) unlocked_count: number;
  @ApiProperty({ example: 20 }) total: number;
  @ApiProperty({ type: [player_achievement] }) items: player_achievement[];
}

// ---------- profiles ----------

export class profile_stats {
  @ApiProperty() races_total: number;
  @ApiProperty() daily_played: number;
  @ApiProperty({ description: 'Finished dailies (won or timed out) - what streaks count' }) daily_completed: number;
  @ApiProperty() daily_won: number;
  @ApiProperty() practice_played: number;
  @ApiProperty() practice_won: number;
  @ApiProperty() wins_total: number;
  @ApiProperty({ example: 0.75 }) win_rate: number;
  @ApiProperty() best_score: number;
  @ApiProperty({ nullable: true }) fastest_win_ms: number | null;
  @ApiProperty({ nullable: true }) fewest_hops_win: number | null;
  @ApiProperty({ nullable: true }) avg_hops_won: number | null;
  @ApiProperty() total_clicks: number;
  @ApiProperty() total_time_ms: number;
  @ApiProperty() hints_used_total: number;
  @ApiProperty({ description: 'Consecutive UTC dates with a finished daily, computed against today' }) current_daily_streak: number;
  @ApiProperty() longest_daily_streak: number;
  @ApiProperty({ format: 'date', nullable: true }) last_daily_date: string | null;
  @ApiProperty({ description: "true when the streak is alive but today's daily is not done yet" }) streak_at_risk: boolean;
}

export class player_summary {
  @ApiProperty({ format: 'uuid' }) user_id: string;
  @ApiProperty({ example: 'marco' }) nickname: string;
  @ApiProperty({ example: 'Marco' }) display_name: string;
  @ApiProperty({ nullable: true, example: '/media/avatar_3f2a.webp' }) avatar_url: string | null;
  @ApiProperty({ enum: ACCENT_COLORS }) accent_color: string;
  @ApiProperty({ type: country_ref, nullable: true }) country: country_ref | null;
  @ApiProperty({ type: country_ref, nullable: true }) region: country_ref | null;
  @ApiProperty() is_verified: boolean;
  @ApiProperty({ example: 3 }) level: number;
  @ApiProperty({ example: 640 }) xp: number;
  @ApiProperty({ example: 4 }) current_daily_streak: number;
}

export class public_profile_response {
  @ApiProperty({ format: 'uuid' }) user_id: string;
  @ApiProperty({ example: 'marco' }) nickname: string;
  @ApiProperty({ example: 'Marco' }) display_name: string;
  @ApiProperty({ nullable: true, maxLength: 280 }) bio: string | null;
  @ApiProperty({ nullable: true, example: '/media/avatar_3f2a.webp' }) avatar_url: string | null;
  @ApiProperty({ nullable: true, example: '/media/banner_9c1d.webp' }) banner_url: string | null;
  @ApiProperty({ enum: ACCENT_COLORS }) accent_color: string;
  @ApiPropertyOptional({ example: '#3b82f6' }) accent_hex?: string;
  @ApiProperty({ type: country_ref, nullable: true }) country: country_ref | null;
  @ApiProperty({ type: geo_region, nullable: true, description: 'Spanish autonomous community / city, null outside Spain' })
  region: geo_region | null;
  @ApiPropertyOptional({ nullable: true, example: 'Rembrandt' }) favorite_article?: string | null;
  @ApiProperty() is_verified: boolean;
  @ApiProperty({ format: 'date-time' }) created_at: string;
  @ApiProperty({ example: 3, description: 'floor(sqrt(xp / 100)) + 1' }) level: number;
  @ApiProperty({ example: 640 }) xp: number;
  @ApiPropertyOptional({ example: 240 }) xp_into_level?: number;
  @ApiPropertyOptional({ example: 500 }) xp_for_next_level?: number;
  @ApiProperty({ type: profile_stats }) stats: profile_stats;
  @ApiProperty({ type: [medal] }) medals: medal[];
  @ApiProperty({ type: [medal], description: 'Up to 6 medals pinned by the owner' }) showcase_medals: medal[];
  @ApiProperty() achievements_unlocked_count: number;
  @ApiProperty() followers_count: number;
  @ApiProperty() following_count: number;
  @ApiPropertyOptional({ description: 'Only meaningful with a token' }) is_self?: boolean;
  @ApiProperty({ description: 'false for anonymous callers' }) is_following: boolean;
  @ApiPropertyOptional() follows_you?: boolean;
  @ApiProperty({ description: 'Mutual follow' }) is_friend: boolean;
}

export class heatmap_day {
  @ApiProperty({ format: 'date' }) date: string;
  @ApiProperty({ example: 1 }) count: number;
  @ApiProperty({ example: 2, description: '0 none, 1 finished, 2 won' }) value: number;
  @ApiProperty({ nullable: true, example: 'won' }) status: string | null;
  @ApiProperty({ nullable: true }) score: number | null;
}

export class heatmap_response {
  @ApiProperty() nickname: string;
  @ApiProperty({ format: 'date' }) start_date: string;
  @ApiProperty({ format: 'date' }) end_date: string;
  @ApiProperty() total_completed: number;
  @ApiProperty({ type: [String], example: ['2026-12-01', '2026-12-02'] }) daily_dates: string[];
  @ApiProperty() current_daily_streak: number;
  @ApiProperty() longest_daily_streak: number;
  @ApiProperty({ type: [heatmap_day], description: 'Last 365 UTC days' }) days: heatmap_day[];
}

export class follow_list_item extends player_summary {
  @ApiProperty({ format: 'date-time' }) followed_at: string;
}

export class follow_list_response {
  @ApiProperty() nickname: string;
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() page_size: number;
  @ApiProperty({ type: [follow_list_item] }) items: follow_list_item[];
}

export class public_attempt {
  @ApiProperty({ format: 'uuid' }) attempt_id: string;
  @ApiProperty({ enum: ['daily', 'practice'] }) mode: string;
  @ApiProperty({ enum: theme_ids, description: 'themed daily (practice races and pre-theme rows: general unless themed)' }) theme: string;
  @ApiProperty({ example: 'General' }) theme_label: string;
  @ApiProperty({ enum: ['won', 'lost', 'expired', 'abandoned'] }) status: string;
  @ApiProperty() score: number;
  @ApiProperty() hops: number;
  @ApiProperty() elapsed_ms: number;
  @ApiProperty() hints_used: number;
  @ApiProperty({ format: 'date' }) utc_date: string;
  @ApiProperty() start_title: string;
  @ApiProperty() target_title: string;
  @ApiProperty({ type: [String], nullable: true, description: "null while the route is secret (today's daily, until the UTC day ends)" })
  route_titles: string[] | null;
  @ApiProperty() route_hidden: boolean;
  @ApiProperty({ format: 'date-time' }) finished_at: string;
  @ApiPropertyOptional() xp_gained?: number;
}

export class public_attempts_response {
  @ApiProperty() nickname: string;
  @ApiProperty({ type: [public_attempt] }) items: public_attempt[];
}

export class activity_item {
  @ApiProperty() activity_id: number;
  @ApiProperty({ enum: ['won_daily', 'new_streak_record', 'achievement_unlocked', 'level_up', 'followed'] }) kind: string;
  @ApiProperty({ format: 'date-time' }) created_at: string;
  @ApiProperty({ type: player_summary }) actor: player_summary;
  @ApiProperty({ type: 'object', additionalProperties: true }) payload: Record<string, unknown>;
}

export class activity_response {
  @ApiProperty({ type: [activity_item] }) items: activity_item[];
  @ApiProperty({ nullable: true, description: 'Pass as ?before= for the next page' }) next_before: number | null;
}

// ---------- me ----------

export class update_profile_request {
  @ApiPropertyOptional({ maxLength: 32, nullable: true }) @IsOptional() @IsString() @MaxLength(32) display_name?: string | null;
  @ApiPropertyOptional({ maxLength: 280, nullable: true }) @IsOptional() @IsString() @MaxLength(280) bio?: string | null;
  @ApiPropertyOptional({ enum: ACCENT_COLORS, description: 'One of the fixed palette (validated by social_service)' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z]{2,16}$/)
  accent_color?: string;
  @ApiPropertyOptional({ example: 'ES', description: 'ISO 3166-1 alpha-2' })
  @IsOptional()
  @Matches(/^[A-Za-z]{2}$/, { message: 'country_code must be an ISO 3166-1 alpha-2 code' })
  country_code?: string;
  @ApiPropertyOptional({ example: 'ES-CE', nullable: true, description: 'Required iff country_code is ES (ISO 3166-2:ES); null otherwise' })
  @IsOptional()
  @Matches(/^[A-Za-z]{2}-[A-Za-z]{2}$/, { message: 'region_code must look like ES-CE' })
  region_code?: string | null;
  @ApiPropertyOptional({ maxLength: 255, nullable: true, example: 'Rembrandt' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  favorite_article?: string | null;
  @ApiPropertyOptional({ type: [String], maxItems: 6, example: ['verified', 'region_es-ce'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  showcase_medals?: string[];
}

export class upload_request {
  @ApiProperty({ type: 'string', format: 'binary', description: 'jpeg/png/webp/gif, at most 3 MB' }) file: unknown;
}

export class upload_response {
  @ApiPropertyOptional({ example: '/media/avatar_3f2a.webp' }) avatar_url?: string;
  @ApiPropertyOptional({ example: '/media/banner_9c1d.webp' }) banner_url?: string;
  @ApiProperty({ example: 'avatar_3f2a.webp' }) file: string;
  @ApiProperty({ example: 'image/webp' }) content_type: string;
  @ApiProperty() bytes: number;
}

export class delete_media_response {
  @ApiProperty() deleted: boolean;
}

export class mission {
  @ApiProperty({ example: 'finish_daily' }) mission_id: string;
  @ApiProperty({ example: "Finish today's daily" }) title: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: ['daily', 'weekly'] }) period: string;
  @ApiProperty({ example: '2026-12-02', description: 'UTC date for daily missions, ISO week key for weekly ones' }) period_key: string;
  @ApiProperty() progress: number;
  @ApiProperty() target: number;
  @ApiProperty() xp: number;
  @ApiProperty() completed: boolean;
  @ApiProperty({ format: 'date-time', nullable: true }) completed_at: string | null;
  @ApiProperty({ description: 'XP is granted on claim' }) claimed: boolean;
  @ApiProperty({ format: 'date-time', nullable: true }) claimed_at: string | null;
}

export class missions_response {
  @ApiProperty({ format: 'date' }) utc_date: string;
  @ApiProperty({ example: '2026-W49' }) week_key: string;
  @ApiProperty({ type: [mission], description: '3 daily missions, the same for everyone, chosen by UTC date' }) daily: mission[];
  @ApiProperty({ type: [mission], description: '1 weekly mission' }) weekly: mission[];
  @ApiProperty({ format: 'date-time' }) daily_resets_at: string;
  @ApiProperty({ format: 'date-time' }) weekly_resets_at: string;
}

export class claim_mission_response {
  @ApiProperty({ type: mission }) mission: mission;
  @ApiPropertyOptional() xp_gained?: number;
  @ApiPropertyOptional() level?: number;
}

export class rewards_response {
  @ApiProperty({ format: 'uuid' }) attempt_id: string;
  @ApiProperty() mode: string;
  @ApiProperty() status: string;
  @ApiPropertyOptional({ description: 'XP gained, achievements unlocked, mission progress, level up' }) xp_gained?: number;
}

// ---------- follows / feed / players / leaderboards ----------

export class follow_response {
  @ApiProperty() nickname: string;
  @ApiProperty() is_following: boolean;
  @ApiProperty() is_friend: boolean;
  @ApiPropertyOptional({ description: 'POST: false when already following' }) created?: boolean;
  @ApiPropertyOptional({ description: 'DELETE: false when not following' }) deleted?: boolean;
}

export class players_query {
  @ApiPropertyOptional({ description: 'Nickname or display name contains' }) @IsOptional() @IsString() @MaxLength(40) query?: string;
  @ApiPropertyOptional({ example: 'ES' }) @IsOptional() @Matches(/^[A-Za-z]{2}$/) country_code?: string;
  @ApiPropertyOptional({ enum: PLAYER_SORTS, default: 'xp' }) @IsOptional() @IsIn(PLAYER_SORTS as unknown as string[]) sort?: string;
  @ApiPropertyOptional({ example: 1 }) @IsOptional() @Matches(/^[1-9][0-9]{0,5}$/, { message: 'page must be a positive integer' }) page?: string;
  @ApiPropertyOptional({ example: 20 }) @IsOptional() @Matches(/^[1-9][0-9]?$/, { message: 'page_size must be 1-99' }) page_size?: string;
}

export class players_response {
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() page_size: number;
  @ApiProperty({ enum: PLAYER_SORTS }) sort: string;
  @ApiProperty({ type: [player_summary] }) items: player_summary[];
}

export class ranked_player {
  @ApiProperty({ description: 'Dense rank (ties share a rank)' }) rank: number;
  @ApiProperty({ type: player_summary }) player: player_summary;
  @ApiPropertyOptional({ description: 'Ranked value on /xp and /wins' }) value?: number;
  @ApiPropertyOptional({ description: 'Ranked value on /streaks' }) streak?: number;
  @ApiProperty() longest_daily_streak: number;
  @ApiProperty() xp: number;
  @ApiProperty() level: number;
}

export class leaderboard_social_response {
  @ApiPropertyOptional({ enum: ['current', 'longest'], description: '/streaks only' }) order?: string;
  @ApiPropertyOptional({ format: 'date', description: '/streaks only' }) utc_date?: string;
  @ApiProperty({ type: [ranked_player] }) items: ranked_player[];
}

export class today_finisher {
  @ApiProperty({ description: 'Finishing order (1 = first to finish today)' }) position: number;
  @ApiProperty({ format: 'uuid', description: 'Opens GET /api/replays/{attempt_id} (spoiler-guarded)' }) attempt_id: string;
  @ApiProperty({ enum: theme_ids }) theme: string;
  @ApiProperty({ type: player_summary }) player: player_summary;
  @ApiProperty({ enum: ['won', 'lost', 'expired'] }) status: string;
  @ApiProperty() score: number;
  @ApiProperty() hops: number;
  @ApiProperty() elapsed_ms: number;
  @ApiProperty() current_daily_streak: number;
  @ApiProperty({ format: 'date-time' }) finished_at: string;
}

export class today_finishers_response {
  @ApiProperty({ format: 'date' }) utc_date: string;
  @ApiProperty({ enum: theme_ids }) theme: string;
  @ApiProperty({ example: 'General' }) theme_label: string;
  @ApiProperty() total: number;
  @ApiProperty({ type: [today_finisher] }) items: today_finisher[];
}
