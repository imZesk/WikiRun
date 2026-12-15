import { Injectable } from '@nestjs/common';
import { attempts_store } from '../attempts/attempts_store.js';
import { utc_date_of } from '../attempts/game_rules.js';
import { theme_label, theme_or_default } from '../themes/themes.js';

const HISTORY_LIMIT = 50;

@Injectable()
export class users_service {
  constructor(private readonly store: attempts_store) {}

  async history(user_id: string) {
    await this.store.expire_overdue({ user_id });
    const rows = await this.store.list_user_attempts(user_id, HISTORY_LIMIT);
    return {
      items: rows.map((row) => {
        const started_at = new Date(row.started_at);
        return {
          attempt_id: row.attempt_id,
          mode: row.mode,
          theme: theme_or_default(row.theme),
          theme_label: theme_label(row.theme),
          status: row.status,
          score: row.status === 'active' ? null : (row.score ?? 0),
          hops: row.hops,
          utc_date: row.utc_date ?? utc_date_of(started_at),
          start_title: row.start_title,
          target_title: row.target_title,
          started_at: started_at.toISOString(),
        };
      }),
    };
  }
}
