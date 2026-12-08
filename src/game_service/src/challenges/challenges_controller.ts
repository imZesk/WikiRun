import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { attempts_store } from '../attempts/attempts_store.js';
import type { auth_user } from '../auth/auth_types.js';
import { current_user, optional_jwt_auth_guard } from '../auth/jwt_auth_guard.js';
import { knowledge_client } from '../knowledge/knowledge_client.js';
import type { knowledge_summary } from '../knowledge/knowledge_types.js';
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

@ApiTags('challenges')
@Controller('challenges')
export class challenges_controller {
  constructor(
    private readonly challenges: challenges_service,
    private readonly knowledge: knowledge_client,
    private readonly store: attempts_store,
  ) {}

  @Get('today')
  @UseGuards(optional_jwt_auth_guard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Today's shared daily race (created lazily per UTC date). already_played reflects the caller when authenticated." })
  async today(@current_user() user?: auth_user) {
    const challenge = await this.challenges.get_or_create_daily();
    const [start, target, attempt] = await Promise.all([
      this.knowledge.get_summary_or_fallback(challenge.start_title),
      this.knowledge.get_summary_or_fallback(challenge.target_title),
      user ? this.store.find_daily_attempt(user.user_id, challenge.challenge_id) : Promise.resolve(null),
    ]);
    return {
      challenge_id: challenge.challenge_id,
      utc_date: challenge.utc_date,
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
