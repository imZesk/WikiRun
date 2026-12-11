// What a finished race earned, computed by diffing the player's social state taken
// before the race with the state after social_service processed the attempt event.

export interface reward_snapshot {
  xp: number;
  level: number;
  unlocked: string[];
  /** mission_id@period_key -> progress */
  missions: Record<string, { progress: number; target: number; title: string; completed: boolean }>;
  streak: number;
}

export interface reward_diff {
  xp_gained: number;
  level_before: number;
  level_after: number;
  new_achievements: string[];
  mission_changes: { key: string; title: string; before: number; after: number; target: number; completed_now: boolean }[];
  streak_before: number;
  streak_after: number;
}

export function diff_rewards(before: reward_snapshot, after: reward_snapshot): reward_diff {
  const unlocked_before = new Set(before.unlocked);
  const mission_changes: reward_diff['mission_changes'] = [];
  for (const [key, now] of Object.entries(after.missions)) {
    const was = before.missions[key];
    const before_progress = was?.progress ?? 0;
    if (now.progress > before_progress || (now.completed && !was?.completed)) {
      mission_changes.push({ key, title: now.title, before: before_progress, after: now.progress, target: now.target, completed_now: now.completed && !was?.completed });
    }
  }
  return {
    xp_gained: Math.max(0, after.xp - before.xp),
    level_before: before.level,
    level_after: after.level,
    new_achievements: after.unlocked.filter((id) => !unlocked_before.has(id)),
    mission_changes,
    streak_before: before.streak,
    streak_after: after.streak,
  };
}

export function has_rewards(diff: reward_diff): boolean {
  return diff.xp_gained > 0 || diff.new_achievements.length > 0 || diff.mission_changes.length > 0 || diff.level_after > diff.level_before || diff.streak_after !== diff.streak_before;
}

/** GET /api/me/rewards/{attempt_id} (social_service): exactly what one attempt earned. */
export interface attempt_rewards {
  attempt_id: string;
  xp_gained: number;
  level_before: number;
  level_after: number;
  achievements_unlocked?: { achievement_id: string; name?: string }[];
  missions_completed?: { mission_id: string; period_key: string; title: string; progress: number; target: number }[];
  missions_progressed?: { mission_id: string; period_key: string; title: string; progress: number; target: number }[];
  current_daily_streak?: number;
}

/** Converts the authoritative per-attempt rewards into the panel's diff shape. */
export function rewards_to_diff(rewards: attempt_rewards, baseline: reward_snapshot | null): reward_diff {
  const change = (item: NonNullable<attempt_rewards['missions_completed']>[number], completed_now: boolean) => {
    const key = `${item.mission_id}@${item.period_key}`;
    return { key, title: item.title, before: baseline?.missions[key]?.progress ?? 0, after: item.progress, target: item.target, completed_now };
  };
  const streak_after = rewards.current_daily_streak ?? baseline?.streak ?? 0;
  return {
    xp_gained: Math.max(0, rewards.xp_gained ?? 0),
    level_before: rewards.level_before,
    level_after: rewards.level_after,
    new_achievements: (rewards.achievements_unlocked ?? []).map((item) => item.achievement_id),
    mission_changes: [...(rewards.missions_completed ?? []).map((item) => change(item, true)), ...(rewards.missions_progressed ?? []).map((item) => change(item, false))],
    streak_before: baseline?.streak ?? streak_after,
    streak_after,
  };
}

const storage_prefix = 'wikirun_reward_baseline_';

export function save_baseline(attempt_id: string, snapshot: reward_snapshot): void {
  try {
    window.sessionStorage.setItem(storage_prefix + attempt_id, JSON.stringify(snapshot));
  } catch {
    /* rewards panel just won't show a diff */
  }
}

export function load_baseline(attempt_id: string): reward_snapshot | null {
  try {
    const raw = window.sessionStorage.getItem(storage_prefix + attempt_id);
    return raw ? (JSON.parse(raw) as reward_snapshot) : null;
  } catch {
    return null;
  }
}
