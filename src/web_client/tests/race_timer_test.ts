import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { create_race_timer } from '../src/game/race_timer';

describe('race_timer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ticks once per whole second and expires exactly once', () => {
    const ticks: number[] = [];
    const on_expire = vi.fn();
    const timer = create_race_timer({ remaining_ms: 3000, on_tick: (ms) => ticks.push(Math.ceil(ms / 1000)), on_expire });
    expect(ticks).toEqual([3]);
    vi.advanceTimersByTime(3500);
    expect(ticks).toEqual([3, 2, 1, 0]);
    expect(on_expire).toHaveBeenCalledTimes(1);
    expect(timer.is_running()).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(on_expire).toHaveBeenCalledTimes(1);
  });

  it('resyncs from the server value', () => {
    const on_tick = vi.fn();
    const timer = create_race_timer({ remaining_ms: 300_000, on_tick, on_expire: vi.fn() });
    vi.advanceTimersByTime(10_000);
    expect(Math.ceil(timer.remaining() / 1000)).toBe(290);
    timer.sync(120_000); // server says less time is left (e.g. tab was asleep)
    expect(timer.remaining()).toBe(120_000);
    expect(on_tick).toHaveBeenLastCalledWith(120_000);
    timer.stop();
  });

  it('expires immediately when the server says 0 and restarts after a positive sync', () => {
    const on_expire = vi.fn();
    const timer = create_race_timer({ remaining_ms: 0, on_tick: vi.fn(), on_expire });
    expect(on_expire).toHaveBeenCalledTimes(1);
    timer.sync(2000);
    expect(timer.is_running()).toBe(true);
    vi.advanceTimersByTime(2500);
    expect(on_expire).toHaveBeenCalledTimes(2);
  });
});
