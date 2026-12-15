import { describe, expect, it } from 'vitest';
import { merge_sample, ms_until, sample_offset, server_now_ms } from '../src/shared/arena_clock';
import {
  countdown_seconds,
  lane_index_at,
  match_phase,
  match_poll_ms,
  me_and_opponent,
  proximity_label,
  proximity_steps,
  result_title,
  result_reason_text,
  unrated_note,
  bot_rated_per_day,
  shows_bot_offer,
  waited_seconds,
} from '../src/shared/arena_state';
import { parse_shell_message, game_channel, game_url } from '../src/shared/game_bridge';
import type { arena_player_view } from '../src/api/arena_types';

const iso = (ms: number) => new Date(ms).toISOString();

describe('server clock offset', () => {
  it('assumes the server answered half-way through the round trip', () => {
    // local clock 2 s behind the server, 200 ms round trip
    const sample = sample_offset(iso(10_000 + 2_000 + 100), 10_000, 10_200);
    expect(sample).toEqual({ offset_ms: 2_000, rtt_ms: 200, at: 10_200 });
    expect(server_now_ms(sample, 20_000)).toBe(22_000);
  });

  it('rejects broken samples', () => {
    expect(sample_offset('not a date', 0, 10)).toBeNull();
    expect(sample_offset(iso(5), 10, 5)).toBeNull();
  });

  it('keeps the lowest-latency sample until it goes stale', () => {
    const fast = { offset_ms: 100, rtt_ms: 40, at: 1_000 };
    const slow = { offset_ms: 900, rtt_ms: 800, at: 2_000 };
    expect(merge_sample(fast, slow)).toBe(fast);
    expect(merge_sample(slow, fast)).toBe(fast);
    expect(merge_sample(null, slow)).toBe(slow);
    expect(merge_sample(fast, null)).toBe(fast);
    const later = { offset_ms: 300, rtt_ms: 500, at: 40_000 };
    expect(merge_sample(fast, later)).toBe(later);
  });

  it('counts down to a server instant through the offset', () => {
    const sample = { offset_ms: 3_000, rtt_ms: 50, at: 0 };
    // server says ends at 100 s; local 90 s is server 93 s
    expect(ms_until(iso(100_000), sample, 90_000)).toBe(7_000);
    expect(ms_until(iso(100_000), null, 90_000)).toBe(10_000);
    expect(ms_until(iso(100_000), sample, 99_000)).toBe(0);
    expect(ms_until('garbage', sample, 0)).toBe(0);
  });
});

describe('arena match view logic', () => {
  const sample = { offset_ms: 1_000, rtt_ms: 20, at: 0 };

  it('moves from countdown to live on the corrected clock', () => {
    const state = { status: 'countdown' as const, starts_at: iso(10_000) };
    expect(match_phase(state, sample, 8_000)).toBe('countdown');
    expect(countdown_seconds(state.starts_at, sample, 8_000)).toBe(1);
    expect(countdown_seconds(state.starts_at, null, 5_500)).toBe(5);
    expect(match_phase(state, sample, 9_000)).toBe('live');
    expect(match_phase({ status: 'live', starts_at: iso(10_000) }, sample, 0)).toBe('live');
    expect(match_phase({ status: 'finished', starts_at: iso(10_000) }, sample, 0)).toBe('finished');
  });

  it('polls every second until the match is finished', () => {
    expect(match_poll_ms(undefined)).toBe(1000);
    expect(match_poll_ms('countdown')).toBe(1000);
    expect(match_poll_ms('live')).toBe(1000);
    expect(match_poll_ms('finished')).toBe(false);
  });

  it('fills the proximity meter in three steps', () => {
    expect(proximity_steps('far')).toBe(1);
    expect(proximity_steps('two_clicks')).toBe(2);
    expect(proximity_steps('one_click')).toBe(3);
    expect(proximity_steps('arrived')).toBe(3);
    expect(proximity_label('far')).toBe('Far');
    expect(proximity_label('two_clicks')).toBe('2 clicks away');
    expect(proximity_label('one_click')).toBe('1 click away');
  });

  it('offers WikiBot after 20 s of searching, or when the server says so', () => {
    const searching = { status: 'searching' as const, joined_at: iso(0), bot_offer: false, players_searching: 1 };
    expect(waited_seconds(searching, 19_900)).toBe(19);
    expect(shows_bot_offer(searching, 19)).toBe(false);
    expect(shows_bot_offer(searching, 20)).toBe(true);
    expect(shows_bot_offer({ ...searching, bot_offer: true }, 3)).toBe(true);
    expect(shows_bot_offer({ status: 'idle', bot_offer: true, players_searching: 0 }, 30)).toBe(false);
    expect(waited_seconds({ status: 'searching', waited_s: 12, bot_offer: false, players_searching: 2 }, 0)).toBe(12);
    expect(waited_seconds(null)).toBe(0);
  });

  it('splits players into me and the opponent', () => {
    const player = (slot: 0 | 1, is_me: boolean) => ({ slot, is_me, nickname: `p${slot}` }) as arena_player_view;
    const { me, opponent } = me_and_opponent([player(0, false), player(1, true)]);
    expect(me?.slot).toBe(1);
    expect(opponent?.slot).toBe(0);
  });

  it('names results plainly, and WikiBot by name', () => {
    expect(result_title('win', 'arrived', true)).toBe('You beat WikiBot');
    expect(result_title('loss', 'arrived', false)).toBe('You lost');
    expect(result_title('loss', 'forfeit', false)).toBe('You forfeited');
    expect(result_title('draw', 'draw', false)).toBe('Draw');
    expect(result_title('draw', 'cancelled', true)).toBe('No contest');
    expect(result_reason_text('cancelled', 'draw')).toContain('does not count');
  });

  it('explains an unrated match, and says nothing for a rated one', () => {
    expect(unrated_note({ rated: true, reason: 'arrived' }, true)).toBeNull();
    expect(unrated_note({ reason: 'arrived' }, false)).toBeNull();
    expect(unrated_note({ rated: false, reason: 'cancelled' }, false)).toBe('No contest, nothing changes');
    expect(unrated_note({ rated: false, reason: 'arrived' }, true)).toContain(`${bot_rated_per_day} rated WikiBot matches`);
    expect(unrated_note({ rated: false, reason: 'time' }, false)).toBe('This match was not rated');
  });

  it('places a replay lane on the shared clock', () => {
    expect(lane_index_at([5_000, 12_000], 0)).toBe(0);
    expect(lane_index_at([5_000, 12_000], 5_000)).toBe(1);
    expect(lane_index_at([5_000, 12_000], 60_000)).toBe(2);
  });
});

describe('duel bridge commands', () => {
  it('accepts the duel clock and the finish, rejects junk', () => {
    expect(parse_shell_message({ channel: game_channel, command: { kind: 'duel_clock', remaining_ms: 1500 } })).toEqual({ kind: 'duel_clock', remaining_ms: 1500 });
    expect(parse_shell_message({ channel: game_channel, command: { kind: 'duel_clock', remaining_ms: -1 } })).toBeNull();
    expect(parse_shell_message({ channel: game_channel, command: { kind: 'arena_finished', result: 'win' } })).toEqual({ kind: 'arena_finished', result: 'win' });
    expect(parse_shell_message({ channel: game_channel, command: { kind: 'arena_finished', result: 'boom' } })).toEqual({ kind: 'arena_finished', result: null });
  });

  it('opens the game window in duel mode', () => {
    expect(game_url('a1', 'm 2')).toBe('/game.html?attempt_id=a1&duel=m%202');
    expect(game_url('a1')).toBe('/game.html?attempt_id=a1');
  });
});
