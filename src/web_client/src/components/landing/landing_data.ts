// Data the landing reads anonymously: everything shown is live from the API (or the mock layer).
import { useEffect, useState } from 'react';
import { use_profile, use_profile_attempts, use_streak_leaders } from '../../hooks/use_social';

/** The runner with the longest live streak: the landing's profile preview and example route. */
export function use_featured_runner() {
  const leaders = use_streak_leaders();
  const nickname = leaders.data?.items[0]?.nickname;
  const profile = use_profile(nickname);
  return { nickname, profile };
}

/** The featured runner's latest public route (today's daily stays hidden by the API until the day is over). */
export function use_featured_route(nickname: string | undefined) {
  const attempts = use_profile_attempts(nickname);
  const attempt = attempts.data?.items.find((item) => item.status === 'won' && (item.route_titles?.length ?? 0) >= 2);
  return { attempt, loading: attempts.isLoading };
}

/** Time left until the next UTC day, as "8h 05m". */
export function until_next_utc_day(now: number): string {
  const date = new Date(now);
  const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
  const total = Math.max(0, Math.floor((next - now) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

/** Re-renders every 30 s with the countdown to the next daily race. */
export function use_next_race_countdown(): string {
  const [now, set_now] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => set_now(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return until_next_utc_day(now);
}
