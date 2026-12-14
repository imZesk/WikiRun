import { describe, expect, it } from 'vitest';
import { flatten_board_row } from '../src/api/social_api';
import type { streak_leader, today_finisher, wins_leader, xp_leader } from '../src/api/social_types';

const player = { user_id: 'u1', nickname: 'kenji_t', display_name: 'Kenji T.', avatar_url: null, current_daily_streak: 34, level: 11, xp: 10237 };

describe('flatten_board_row (social_service leaderboard rows)', () => {
  it('flattens a streak row and maps streak to current_daily_streak', () => {
    const row = flatten_board_row<streak_leader>({ rank: 1, streak: 34, player, longest_daily_streak: 34, xp: 10237, level: 11 });
    expect(row).toMatchObject({ rank: 1, nickname: 'kenji_t', current_daily_streak: 34, longest_daily_streak: 34 });
    expect(row).not.toHaveProperty('player');
  });

  it('maps the generic value onto xp or wins', () => {
    expect(flatten_board_row<xp_leader>({ rank: 2, value: 900, player }, 'xp').xp).toBe(900);
    expect(flatten_board_row<wins_leader>({ rank: 1, value: 37, player }, 'wins').wins).toBe(37);
  });

  it('maps position to rank for today finishers', () => {
    const row = flatten_board_row<today_finisher>({ position: 3, status: 'won', score: 829, hops: 3, elapsed_ms: 21000, finished_at: '2026-12-02T01:00:00Z', current_daily_streak: 5, player });
    expect(row).toMatchObject({ rank: 3, nickname: 'kenji_t', score: 829, current_daily_streak: 5 });
  });

  it('passes already-flat rows through unchanged', () => {
    const flat = { rank: 1, ...player };
    expect(flatten_board_row<streak_leader>(flat)).toEqual(flat);
  });
});
