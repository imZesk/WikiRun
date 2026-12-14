import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { StreakDisplay, streak_state_of } from '../src/components/app/streak_display';
import { level_for_xp, level_progress, live_streak, streak_tier } from '../src/shared/social_format';

const now = new Date('2026-12-02T15:00:00Z');

describe('streaks', () => {
  it('keeps a streak alive through yesterday and breaks it after a missed day', () => {
    expect(live_streak(5, '2026-12-02', now)).toBe(5);
    expect(live_streak(5, '2026-12-01', now)).toBe(5);
    expect(live_streak(5, '2026-11-30', now)).toBe(0);
    expect(live_streak(0, '2026-12-02', now)).toBe(0);
    expect(live_streak(3, null, now)).toBe(0);
  });

  it('knows whether today is done or at risk', () => {
    expect(streak_state_of(5, '2026-12-02', now)).toBe('done_today');
    expect(streak_state_of(5, '2026-12-01', now)).toBe('at_risk');
    expect(streak_state_of(5, '2026-11-29', now)).toBe('none');
  });

  it('uses the UTC day boundary', () => {
    const just_after_midnight = new Date('2026-12-03T00:00:30Z');
    expect(streak_state_of(5, '2026-12-02', just_after_midnight)).toBe('at_risk');
    expect(live_streak(5, '2026-12-01', just_after_midnight)).toBe(0);
  });

  it('maps lengths to flame tiers', () => {
    expect([0, 2, 3, 6, 7, 29, 30, 99, 100, 250].map(streak_tier)).toEqual([0, 0, 3, 3, 7, 7, 30, 30, 100, 100]);
  });

  it('renders the live number, not the stored one', () => {
    const broken = render(<StreakDisplay current={12} last_daily_date="2026-11-20" now={now} />);
    const element = broken.container.querySelector('[data-streak_state]');
    expect(element?.getAttribute('data-streak_state')).toBe('none');
    expect(element?.textContent).toContain('0');
    broken.unmount();
    const alive = render(<StreakDisplay current={31} last_daily_date="2026-12-02" now={now} longest={40} />);
    const live = alive.container.querySelector('[data-streak_state]');
    expect(live?.getAttribute('data-streak_state')).toBe('done_today');
    expect(live?.getAttribute('data-streak_tier')).toBe('30');
    expect(live?.textContent).toContain('31');
    expect(live?.textContent).toContain('best 40');
  });
});

describe('levels', () => {
  it('follows level = floor(sqrt(xp / 100)) + 1', () => {
    expect(level_for_xp(0)).toBe(1);
    expect(level_for_xp(99)).toBe(1);
    expect(level_for_xp(100)).toBe(2);
    expect(level_for_xp(399)).toBe(2);
    expect(level_for_xp(400)).toBe(3);
    expect(level_for_xp(10000)).toBe(11);
  });

  it('computes progress inside the level', () => {
    expect(level_progress(250)).toEqual({ level: 2, xp_into_level: 150, xp_for_next_level: 300, percent: 50 });
    expect(level_progress(250, { level: 2, xp_into_level: 10, xp_for_next_level: 20 }).percent).toBe(50);
  });
});
