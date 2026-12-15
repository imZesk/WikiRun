// React Query hooks over the game and social API. Query keys are snake_case tuples.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api_client } from '../api/api_client';
import { social_api } from '../api/social_api';
import type { player_sort, profile_patch } from '../api/social_types';
import { use_auth } from './use_auth';
import { default_theme } from '../shared/themes';

export const query_keys = {
  today: ['today_challenge'] as const,
  profile: (nickname: string) => ['profile', nickname.toLowerCase()] as const,
  my_profile: ['me', 'profile'] as const,
  missions: ['me', 'missions'] as const,
  feed: ['me', 'feed'] as const,
};

/** Today's daily of one theme (General when omitted). */
export function use_today_challenge(theme: string = default_theme) {
  const user = use_auth();
  return useQuery({ queryKey: [...query_keys.today, theme, user?.user_id ?? 'anon'], queryFn: () => api_client.get_today_challenge(theme), staleTime: 60_000 });
}

/** Every themed daily of today with the viewer's status (shares the today_challenge key prefix for invalidation). */
export function use_today_all() {
  const user = use_auth();
  return useQuery({ queryKey: [...query_keys.today, 'all', user?.user_id ?? 'anon'], queryFn: api_client.get_today_all, staleTime: 60_000 });
}

/** The theme catalog as the server labels it. */
export function use_themes() {
  return useQuery({ queryKey: ['themes'], queryFn: api_client.get_themes, staleTime: Infinity });
}

export function use_profile(nickname: string | undefined) {
  return useQuery({ queryKey: query_keys.profile(nickname ?? ''), queryFn: () => social_api.get_profile(nickname ?? ''), enabled: Boolean(nickname) });
}

export function use_my_profile() {
  const user = use_auth();
  return useQuery({ queryKey: [...query_keys.my_profile, user?.user_id], queryFn: social_api.get_my_profile, enabled: Boolean(user) });
}

export function use_profile_achievements(nickname: string | undefined) {
  return useQuery({ queryKey: ['profile', (nickname ?? '').toLowerCase(), 'achievements'], queryFn: () => social_api.get_profile_achievements(nickname ?? ''), enabled: Boolean(nickname) });
}

export function use_profile_heatmap(nickname: string | undefined) {
  return useQuery({ queryKey: ['profile', (nickname ?? '').toLowerCase(), 'heatmap'], queryFn: () => social_api.get_profile_heatmap(nickname ?? ''), enabled: Boolean(nickname) });
}

export function use_profile_activity(nickname: string | undefined) {
  return useQuery({ queryKey: ['profile', (nickname ?? '').toLowerCase(), 'activity'], queryFn: () => social_api.get_profile_activity(nickname ?? ''), enabled: Boolean(nickname) });
}

export function use_profile_attempts(nickname: string | undefined) {
  return useQuery({ queryKey: ['profile', (nickname ?? '').toLowerCase(), 'attempts'], queryFn: () => social_api.get_profile_attempts(nickname ?? ''), enabled: Boolean(nickname) });
}

export function use_follow_list(nickname: string | undefined, which: 'followers' | 'following') {
  return useQuery({
    queryKey: ['profile', (nickname ?? '').toLowerCase(), which],
    queryFn: () => (which === 'followers' ? social_api.get_followers(nickname ?? '') : social_api.get_following(nickname ?? '')),
    enabled: Boolean(nickname),
  });
}

export function use_missions() {
  const user = use_auth();
  return useQuery({ queryKey: [...query_keys.missions, user?.user_id], queryFn: social_api.get_my_missions, enabled: Boolean(user) });
}

export function use_feed() {
  const user = use_auth();
  return useQuery({ queryKey: [...query_keys.feed, user?.user_id], queryFn: social_api.get_feed, enabled: Boolean(user) });
}

export function use_today_finishers(theme: string = default_theme) {
  return useQuery({ queryKey: ['leaderboards', 'today_finishers', theme], queryFn: () => social_api.get_today_finishers(theme), refetchInterval: 60_000 });
}

export function use_streak_leaders() {
  return useQuery({ queryKey: ['leaderboards', 'streaks'], queryFn: social_api.get_streak_leaders });
}

export function use_xp_leaders() {
  return useQuery({ queryKey: ['leaderboards', 'xp'], queryFn: social_api.get_xp_leaders });
}

export function use_wins_leaders() {
  return useQuery({ queryKey: ['leaderboards', 'wins'], queryFn: social_api.get_wins_leaders, retry: false });
}

export function use_daily_leaderboard(theme: string = default_theme) {
  return useQuery({ queryKey: ['leaderboards', 'today', theme], queryFn: () => api_client.get_leaderboard(undefined, 50, theme) });
}

export function use_players(params: { query?: string; country_code?: string; sort?: player_sort; page?: number; page_size?: number }) {
  return useQuery({ queryKey: ['players', params], queryFn: () => social_api.get_players(params), placeholderData: (previous) => previous });
}

export function use_achievement_catalog() {
  const user = use_auth();
  return useQuery({ queryKey: ['achievements', user?.user_id ?? 'anon'], queryFn: social_api.get_achievement_catalog, staleTime: 5 * 60_000 });
}

export function use_countries() {
  return useQuery({ queryKey: ['geo', 'countries'], queryFn: social_api.get_countries, staleTime: Infinity });
}

export function use_regions() {
  return useQuery({ queryKey: ['geo', 'regions', 'ES'], queryFn: () => social_api.get_regions('ES'), staleTime: Infinity });
}

export function use_my_attempts() {
  const user = use_auth();
  return useQuery({ queryKey: ['me', 'attempts', user?.user_id], queryFn: api_client.get_my_attempts, enabled: Boolean(user) });
}

/** Follow / unfollow with an optimistic profile update. */
export function use_follow_toggle(nickname: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (follow: boolean) => (follow ? social_api.follow(nickname) : social_api.unfollow(nickname)),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['profile'] });
      void client.invalidateQueries({ queryKey: ['players'] });
      void client.invalidateQueries({ queryKey: query_keys.feed });
      void client.invalidateQueries({ queryKey: query_keys.missions });
    },
  });
}

export function use_profile_patch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: profile_patch) => social_api.patch_my_profile(patch),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}

export function use_claim_mission() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (mission_id: string) => social_api.claim_mission(mission_id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}
