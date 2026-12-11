import { social_api } from '../api/social_api';
import type { reward_snapshot } from '../shared/reward_diff';

/** Reads the current XP, unlocked achievements, missions and streak of the logged-in player. */
export async function take_reward_snapshot(nickname: string): Promise<reward_snapshot> {
  const [profile, achievements, missions] = await Promise.all([
    social_api.get_my_profile(),
    social_api.get_profile_achievements(nickname).catch(() => []),
    social_api.get_my_missions().catch(() => ({ items: [] })),
  ]);
  const mission_map: reward_snapshot['missions'] = {};
  for (const item of missions.items) {
    mission_map[`${item.mission_id}@${item.period_key}`] = { progress: item.progress, target: item.target, title: item.title, completed: Boolean(item.completed_at) };
  }
  return {
    xp: profile.xp,
    level: profile.level,
    unlocked: achievements.filter((item) => item.unlocked_at).map((item) => item.achievement_id),
    missions: mission_map,
    streak: profile.stats?.current_daily_streak ?? 0,
  };
}
