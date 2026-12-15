import { Injectable, NotFoundException } from '@nestjs/common';
import { attempts_store } from '../attempts/attempts_store.js';
import { utc_date_of } from '../attempts/game_rules.js';
import { challenges_service } from '../challenges/challenges_service.js';
import { clock } from '../common/clock.js';
import { DEFAULT_THEME, theme_label, theme_or_default } from '../themes/themes.js';

@Injectable()
export class leaderboard_service {
  constructor(
    private readonly store: attempts_store,
    private readonly challenges: challenges_service,
    private readonly time: clock,
  ) {}

  // challenge_id wins over theme; without it, today's daily of the theme (default general).
  async get_leaderboard(challenge_id: string | undefined, limit: number, theme: string = DEFAULT_THEME) {
    const challenge = challenge_id
      ? await this.challenges.find_by_id(challenge_id)
      : await this.challenges.find_daily(utc_date_of(this.time.now()), theme);
    if (challenge_id && (!challenge || challenge.mode !== 'daily')) throw new NotFoundException('daily challenge not found');
    if (!challenge) return { challenge_id: null, utc_date: utc_date_of(this.time.now()), theme, theme_label: theme_label(theme), items: [] };

    await this.store.expire_overdue({ challenge_id: challenge.challenge_id });
    const rows = await this.store.leaderboard(challenge.challenge_id, limit);
    return {
      challenge_id: challenge.challenge_id,
      utc_date: challenge.utc_date,
      theme: theme_or_default(challenge.theme),
      theme_label: theme_label(challenge.theme),
      items: rows.map((row, index) => ({ rank: index + 1, ...row })),
    };
  }
}
