import { DURATION_S, RULES_VERSION, compute_score, elapsed_ms_between, is_expired, pin_date_for, remaining_ms, utc_date_of } from './game_rules.js';

describe('game_rules (v2)', () => {
  it('uses rules_version 2 and a 300 s limit', () => {
    expect(RULES_VERSION).toBe(2);
    expect(DURATION_S).toBe(300);
  });

  describe('compute_score', () => {
    it('applies max(0, 1000 - 50*hops - floor(elapsed_seconds)) on a win', () => {
      expect(compute_score('won', 5, 94_000)).toBe(656);
      expect(compute_score('won', 3, 0)).toBe(850);
    });
    it('floors elapsed seconds', () => {
      expect(compute_score('won', 4, 86_999)).toBe(714);
    });
    it('never goes below zero (no hop limit, many hops)', () => {
      expect(compute_score('won', 19, 300_000)).toBe(0);
      expect(compute_score('won', 40, 1_000)).toBe(0);
    });
    it('is zero for lost, expired and abandoned attempts', () => {
      expect(compute_score('lost', 2, 10_000)).toBe(0);
      expect(compute_score('expired', 2, 300_000)).toBe(0);
      expect(compute_score('abandoned', 1, 5_000)).toBe(0);
    });
  });

  describe('timing', () => {
    const started = new Date('2026-12-01T10:00:00.000Z');
    it('expires strictly after started_at + duration', () => {
      expect(is_expired(started, 300, new Date('2026-12-01T10:05:00.000Z'))).toBe(false);
      expect(is_expired(started, 300, new Date('2026-12-01T10:05:00.001Z'))).toBe(true);
    });
    it('computes remaining_ms for active attempts only', () => {
      expect(remaining_ms('active', started, 300, new Date('2026-12-01T10:01:00.000Z'))).toBe(240_000);
      expect(remaining_ms('active', started, 300, new Date('2026-12-01T10:09:00.000Z'))).toBe(0);
      expect(remaining_ms('abandoned', started, 300, new Date('2026-12-01T10:01:00.000Z'))).toBe(0);
    });
    it('clamps elapsed time to the duration', () => {
      expect(elapsed_ms_between(started, new Date('2026-12-01T10:00:42.500Z'), 300)).toBe(42_500);
      expect(elapsed_ms_between(started, new Date('2026-12-01T11:00:00.000Z'), 300)).toBe(300_000);
    });
    it('formats the UTC date', () => {
      expect(utc_date_of(new Date('2026-12-01T23:59:59.999Z'))).toBe('2026-12-01');
    });
  });

  describe('pin_date_for', () => {
    it("uses the daily challenge's date, even if the attempt starts after midnight", () => {
      expect(pin_date_for('2026-12-01', new Date('2026-12-02T00:01:00Z'))).toBe('2026-12-01');
    });
    it("uses the practice attempt's start date", () => {
      expect(pin_date_for(null, new Date('2026-12-02T00:01:00Z'))).toBe('2026-12-02');
    });
  });
});
