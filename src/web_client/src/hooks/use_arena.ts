// React Query hooks over the ranked arena API.
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { arena_api } from '../api/arena_api';
import type { arena_match_state, arena_queue_state } from '../api/arena_types';
import { merge_sample, sample_offset, type clock_sample } from '../shared/arena_clock';
import { match_poll_ms } from '../shared/arena_state';
import { use_auth } from './use_auth';

export const arena_keys = {
  all: ['arena'] as const,
  me: (user_id: string | undefined) => ['arena', 'me', user_id ?? 'anon'] as const,
  player: (nickname: string) => ['arena', 'player', nickname.toLowerCase()] as const,
  queue: (user_id: string | undefined) => ['arena', 'queue', user_id ?? 'anon'] as const,
  match: (match_id: string) => ['arena', 'match', match_id] as const,
  replay: (match_id: string) => ['arena', 'replay', match_id] as const,
  leaderboard: (limit: number) => ['arena', 'leaderboard', limit] as const,
  history: (nickname: string | undefined, limit: number) => ['arena', 'history', (nickname ?? 'me').toLowerCase(), limit] as const,
};

export function use_arena_me() {
  const user = use_auth();
  return useQuery({ queryKey: arena_keys.me(user?.user_id), queryFn: arena_api.get_me, enabled: Boolean(user), retry: false });
}

export function use_arena_player(nickname: string | undefined) {
  return useQuery({ queryKey: arena_keys.player(nickname ?? ''), queryFn: () => arena_api.get_player(nickname ?? ''), enabled: Boolean(nickname), retry: false });
}

export function use_arena_leaderboard(limit = 50) {
  return useQuery({ queryKey: arena_keys.leaderboard(limit), queryFn: () => arena_api.get_leaderboard(limit), retry: false, staleTime: 30_000 });
}

export function use_arena_history(nickname: string | undefined, limit = 20) {
  return useQuery({ queryKey: arena_keys.history(nickname, limit), queryFn: () => arena_api.get_history(nickname, limit), enabled: Boolean(nickname), retry: false });
}

/** Queue state, polled every 2 s while searching (each poll also runs the pairing on the server). */
export function use_arena_queue(active: boolean) {
  const user = use_auth();
  return useQuery({
    queryKey: arena_keys.queue(user?.user_id),
    queryFn: arena_api.get_queue,
    enabled: Boolean(user) && active,
    // Always ask the server on mount: a cached answer can be minutes old ('matched' for a finished match).
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.status === 'searching' ? 2000 : false),
    refetchIntervalInBackground: true,
    retry: false,
  });
}

export function use_arena_replay(match_id: string) {
  return useQuery({ queryKey: arena_keys.replay(match_id), queryFn: () => arena_api.get_replay(match_id), retry: false, staleTime: Infinity });
}

export interface arena_match_query {
  data: arena_match_state | undefined;
  error: unknown;
  is_loading: boolean;
  /** Best server-clock sample so far (null until the first answer). */
  clock: clock_sample | null;
  refetch: () => void;
}

/** One match, polled every second until it is finished; every answer refines the server-clock offset. */
export function use_arena_match(match_id: string): arena_match_query {
  const clock_ref = useRef<clock_sample | null>(null);
  const [clock, set_clock] = useState<clock_sample | null>(null);
  const query = useQuery({
    queryKey: arena_keys.match(match_id),
    queryFn: async () => {
      const sent_at = Date.now();
      const state = await arena_api.get_match(match_id);
      const merged = merge_sample(clock_ref.current, sample_offset(state.server_now, sent_at, Date.now()));
      if (merged !== clock_ref.current) {
        clock_ref.current = merged;
        set_clock(merged);
      }
      return state;
    },
    enabled: Boolean(match_id),
    refetchInterval: (current) => match_poll_ms(current.state.data?.status),
    refetchIntervalInBackground: true,
    retry: 2,
  });
  return { data: query.data, error: query.error, is_loading: query.isLoading, clock, refetch: () => void query.refetch() };
}

export function use_arena_invalidate() {
  const client = useQueryClient();
  return () => {
    // The cached queue answer still says {status: 'matched'} for the match that just ended: drop it so /arena
    // never redirects back to a finished match from stale cache.
    client.removeQueries({ queryKey: ['arena', 'queue'] });
    void client.invalidateQueries({ queryKey: arena_keys.all });
    void client.invalidateQueries({ queryKey: ['me'] });
    void client.invalidateQueries({ queryKey: ['profile'] });
  };
}

export function use_join_queue() {
  const client = useQueryClient();
  const user = use_auth();
  return useMutation({
    mutationFn: (theme: string | null) => arena_api.join_queue(theme),
    onSuccess: (state) => client.setQueryData(arena_keys.queue(user?.user_id), state),
  });
}

export function use_leave_queue() {
  const client = useQueryClient();
  const user = use_auth();
  return useMutation({
    mutationFn: arena_api.leave_queue,
    onSettled: () => client.setQueryData(arena_keys.queue(user?.user_id), idle_queue),
  });
}

const idle_queue: arena_queue_state = { status: 'idle', bot_offer: false, players_searching: 0 };
let pending_exit_leave: number | undefined;

/**
 * Leaves the queue (best effort) when the page that is searching goes away: the component unmounts or the tab is
 * closed / navigated away (pagehide). The unmount leave is deferred one tick and cancelled by a re-mount, so the
 * StrictMode mount-unmount-mount in development does not drop a fresh search.
 */
export function use_leave_queue_on_exit(searching: boolean) {
  const client = useQueryClient();
  const user = use_auth();
  const searching_ref = useRef(searching);
  searching_ref.current = searching;
  useEffect(() => {
    window.clearTimeout(pending_exit_leave);
    const leave = (): void => {
      if (!searching_ref.current) return;
      searching_ref.current = false;
      client.setQueryData(arena_keys.queue(user?.user_id), idle_queue);
      arena_api.leave_queue().catch(() => undefined);
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      pending_exit_leave = window.setTimeout(leave, 0);
    };
  }, [client, user?.user_id]);
}

export function use_play_bot() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (theme: string | null) => arena_api.play_bot(theme),
    onSuccess: (state) => client.setQueryData(arena_keys.match(state.id), state),
  });
}

export function use_forfeit(match_id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => arena_api.forfeit(match_id),
    onSuccess: (state) => client.setQueryData(arena_keys.match(match_id), state),
  });
}

/** A clock that re-renders every `interval_ms` (display only). */
export function use_now(interval_ms = 250, enabled = true): number {
  const [now, set_now] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => set_now(Date.now()), interval_ms);
    return () => window.clearInterval(id);
  }, [interval_ms, enabled]);
  return now;
}
