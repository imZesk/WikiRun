import { Injectable, NotFoundException } from '@nestjs/common';
import { attempts_store } from '../attempts/attempts_store.js';
import { utc_date_of } from '../attempts/game_rules.js';
import { challenges_service } from '../challenges/challenges_service.js';
import { clock } from '../common/clock.js';

@Injectable()
export class leaderboard_service {
  constructor(
    private readonly store: attempts_store,
    private readonly challenges: challenges_service,
    private readonly time: clock,
  ) {}

  async get_leaderboard(challenge_id: string | undefined, limit: number) {
    const challenge = challenge_id
      ? await this.challenges.find_by_id(challenge_id)
      : await this.challenges.find_daily(utc_date_of(this.time.now()));
    if (challenge_id && (!challenge || challenge.mode !== 'daily')) throw new NotFoundException('daily challenge not found');
    if (!challenge) return { challenge_id: null, utc_date: utc_date_of(this.time.now()), items: [] };

    await this.store.expire_overdue({ challenge_id: challenge.challenge_id });
    const rows = await this.store.leaderboard(challenge.challenge_id, limit);
    return {
      challenge_id: challenge.challenge_id,
      utc_date: challenge.utc_date,
      items: rows.map((row, index) => ({ rank: index + 1, ...row })),
    };
  }
}
