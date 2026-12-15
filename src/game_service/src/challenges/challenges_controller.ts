import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { attempt_entity, attempt_status } from '../attempts/attempt_entity.js';
import { attempts_store } from '../attempts/attempts_store.js';
import { is_expired, utc_date_of } from '../attempts/game_rules.js';
import type { auth_user } from '../auth/auth_types.js';
import { current_user, optional_jwt_auth_guard } from '../auth/jwt_auth_guard.js';
import { clock } from '../common/clock.js';
import { knowledge_client } from '../knowledge/knowledge_client.js';
import type { knowledge_summary } from '../knowledge/knowledge_types.js';
import { theme_query_dto } from '../themes/theme_query_dto.js';
import { DEFAULT_THEME, THEME_IDS, theme_label } from '../themes/themes.js';
import type { challenge_entity } from './challenge_entity.js';
import { challenges_service } from './challenges_service.js';

function card(title: string, summary: knowledge_summary) {
  return {
    title,
    display_title: summary.display_title || title,
    description: summary.description ?? null,
    extract: summary.extract ?? null,
    thumbnail_url: summary.thumbnail_url ?? null,
  };
}

/** Status as the player sees it: an overdue active attempt is already expired (lazy expiry happens on its next read). */
export function visible_status(attempt: attempt_entity | null, challenge: challenge_entity, now: Date): attempt_status | null {
  if (!attempt) return null;
  if (attempt.status === 'active' && is_expired(attempt.started_at, challenge.duration_s, now)) return 'expired';
  return attempt.status;
}

@ApiTags('challenges')
@Controller('challenges')
export class challenges_controller {
  constructor(
    private readonly challenges: challenges_service,
    private readonly knowledge: knowledge_client,
    private readonly store: attempts_store,
    private readonly time: clock,
  ) {}

  @Get('today')
  @UseGuards(optional_jwt_auth_guard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Today's shared daily race of a theme (default general; created lazily per UTC date). already_played reflects the caller when authenticated.",
  })
  async today(@Query() query: theme_query_dto, @current_user() user?: auth_user) {
    const challenge = await this.challenges.get_or_create_daily(this.time.now(), query.theme ?? DEFAULT_THEME);
    const attempt = user ? await this.store.find_daily_attempt(user.user_id, challenge.challenge_id) : null;
    return this.today_view(challenge, attempt);
  }

  @Get('today/all')
  @UseGuards(optional_jwt_auth_guard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Today's five themed dailies in catalog order, with the caller's status per theme (auth optional) and the finishers count",
  })
  async today_all(@current_user() user?: auth_user) {
    const now = this.time.now();
    const items = await Promise.all(
      THEME_IDS.map(async (theme) => {
        const challenge = await this.challenges.get_or_create_daily(now, theme);
        const [attempt, finishers_count] = await Promise.all([
          user ? this.store.find_daily_attempt(user.user_id, challenge.challenge_id) : Promise.resolve(null),
          this.store.count_finishers(challenge.challenge_id),
        ]);
        const view = await this.today_view(challenge, attempt);
        return { ...view, my_status: visible_status(attempt, challenge, now), my_attempt_id: attempt?.attempt_id ?? null, finishers_count };
      }),
    );
    return { utc_date: utc_date_of(now), items };
  }

  private async today_view(challenge: challenge_entity, attempt: attempt_entity | null) {
    const [start, target] = await Promise.all([
      this.knowledge.get_summary_or_fallback(challenge.start_title),
      this.knowledge.get_summary_or_fallback(challenge.target_title),
    ]);
    return {
      challenge_id: challenge.challenge_id,
      utc_date: challenge.utc_date,
      theme: challenge.theme,
      theme_label: theme_label(challenge.theme),
      start: card(challenge.start_title, start),
      target: card(challenge.target_title, target),
      duration_s: challenge.duration_s,
      rules_version: challenge.rules_version,
      shortest_hops: challenge.shortest_hops,
      already_played: attempt !== null,
      attempt_id: attempt?.attempt_id ?? null,
    };
  }
}
