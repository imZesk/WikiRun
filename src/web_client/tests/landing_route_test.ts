import { describe, expect, it } from 'vitest';
import { shows_landing } from '../src/shared/landing_route';
import { play_target } from '../src/components/landing/landing_nav';
import { until_next_utc_day } from '../src/components/landing/landing_data';

describe('landing routing', () => {
  it('shows the landing at / only to logged-out visitors', () => {
    expect(shows_landing('/', false)).toBe(true);
    expect(shows_landing('/', true)).toBe(false);
  });

  it('always shows the landing at /welcome', () => {
    expect(shows_landing('/welcome', false)).toBe(true);
    expect(shows_landing('/welcome', true)).toBe(true);
    expect(shows_landing('/welcome/', true)).toBe(true);
  });

  it('leaves every other page in the app shell', () => {
    for (const path of ['/login', '/register', '/leaderboards', '/play/daily', '/u/kenji_t', '/welcomes']) {
      expect(shows_landing(path, false)).toBe(false);
      expect(shows_landing(path, true)).toBe(false);
    }
  });

  it('sends the primary action to sign-up or straight to the race', () => {
    expect(play_target(false)).toBe('/register');
    expect(play_target(true)).toBe('/play/daily');
  });

  it('counts down to the next UTC day', () => {
    expect(until_next_utc_day(Date.UTC(2026, 11, 2, 15, 18, 30))).toBe('8h 41m');
    expect(until_next_utc_day(Date.UTC(2026, 11, 2, 23, 59, 59))).toBe('0h 00m');
  });
});
