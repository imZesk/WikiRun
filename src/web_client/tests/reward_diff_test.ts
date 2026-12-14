import { describe, expect, it } from 'vitest';
import { diff_rewards, has_rewards, type reward_snapshot } from '../src/shared/reward_diff';
import { build_profile_patch } from '../src/pages/settings_page';

const before: reward_snapshot = {
  xp: 900,
  level: 3,
  unlocked: ['first_daily'],
  missions: { 'finish_daily@2026-12-02': { progress: 0, target: 1, title: 'Finish today’s daily', completed: false } },
  streak: 4,
};

describe('reward diff', () => {
  it('reports XP, level-ups, new achievements and mission progress', () => {
    const after: reward_snapshot = {
      xp: 1080,
      level: 4,
      unlocked: ['first_daily', 'first_win', 'streak_3'],
      missions: {
        'finish_daily@2026-12-02': { progress: 1, target: 1, title: 'Finish today’s daily', completed: true },
        'weekly_daily_5@2026-11-30': { progress: 2, target: 5, title: 'Five-day week', completed: false },
      },
      streak: 5,
    };
    const diff = diff_rewards(before, after);
    expect(diff.xp_gained).toBe(180);
    expect(diff.level_after).toBe(4);
    expect(diff.new_achievements).toEqual(['first_win', 'streak_3']);
    expect(diff.mission_changes.map((change) => [change.key, change.completed_now])).toEqual([
      ['finish_daily@2026-12-02', true],
      ['weekly_daily_5@2026-11-30', false],
    ]);
    expect(has_rewards(diff)).toBe(true);
  });

  it('is empty when nothing changed yet (event not processed)', () => {
    const diff = diff_rewards(before, before);
    expect(has_rewards(diff)).toBe(false);
  });
});

describe('profile patch', () => {
  const base = { display_name: 'Marco', bio: '', accent_color: 'teal', country_code: 'ES', region_code: 'ES-CE', favorite_article: '', showcase_medals: ['verified'] };

  it('sends only changed fields', () => {
    expect(build_profile_patch(base, { ...base, bio: '  hola  ' })).toEqual({ bio: 'hola' });
    expect(build_profile_patch(base, base)).toEqual({});
  });

  it('sends country and region together and nulls the region outside Spain', () => {
    expect(build_profile_patch(base, { ...base, country_code: 'PT', region_code: 'ES-CE' })).toEqual({ country_code: 'PT', region_code: null });
    expect(build_profile_patch(base, { ...base, region_code: 'ES-ML' })).toEqual({ country_code: 'ES', region_code: 'ES-ML' });
  });

  it('clears empty text fields to null', () => {
    expect(build_profile_patch(base, { ...base, display_name: '   ' })).toEqual({ display_name: null });
  });
});

describe('rewards_to_diff (GET /me/rewards/{attempt_id})', () => {
  it('maps achievements, completed and progressed missions and the streak', async () => {
    const { rewards_to_diff } = await import('../src/shared/reward_diff');
    const diff = rewards_to_diff({
      attempt_id: 'a1', xp_gained: 1634, level_before: 1, level_after: 5,
      achievements_unlocked: [{ achievement_id: 'first_daily' }, { achievement_id: 'first_win' }],
      missions_completed: [{ mission_id: 'win_under_90s', period_key: '2026-12-02', title: 'Against the clock', progress: 1, target: 1 }],
      missions_progressed: [{ mission_id: 'clicks_25', period_key: '2026-12-02', title: 'Explorer', progress: 3, target: 25 }],
      current_daily_streak: 1,
    }, null);
    expect(diff.xp_gained).toBe(1634);
    expect(diff.new_achievements).toEqual(['first_daily', 'first_win']);
    expect(diff.mission_changes.map((change) => [change.key, change.completed_now])).toEqual([['win_under_90s@2026-12-02', true], ['clicks_25@2026-12-02', false]]);
    expect(diff.streak_after).toBe(1);
  });
});
