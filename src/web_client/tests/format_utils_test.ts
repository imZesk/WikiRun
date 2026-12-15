import { describe, expect, it } from 'vitest';
import {
  build_share_text,
  result_subtitle,
  compute_score,
  format_countdown,
  new_request_id,
  normalise_title,
  title_to_path,
  utc_date_of,
  wikipedia_permanent_url,
} from '../src/shared/format_utils';

describe('format_countdown', () => {
  it('formats mm:ss and rounds up partial seconds', () => {
    expect(format_countdown(300_000)).toBe('05:00');
    expect(format_countdown(59_001)).toBe('01:00');
    expect(format_countdown(9_000)).toBe('00:09');
  });
  it('never goes negative', () => {
    expect(format_countdown(-500)).toBe('00:00');
  });
});

describe('compute_score (rules_version 2)', () => {
  it('is 1000 - 50*hops - floor(seconds) on a win', () => {
    expect(compute_score('won', 5, 94_900)).toBe(656);
    expect(compute_score('won', 2, 5_000)).toBe(895);
  });
  it('is zero for every other outcome and never negative', () => {
    expect(compute_score('lost', 2, 1000)).toBe(0);
    expect(compute_score('expired', 2, 1000)).toBe(0);
    expect(compute_score('abandoned', 1, 1000)).toBe(0);
    expect(compute_score('won', 30, 290_000)).toBe(0);
  });
});

describe('build_share_text', () => {
  it('matches the spec example', () => {
    const text = build_share_text({ label: '2026-12-02', status: 'won', hops: 5, elapsed_ms: 94_400, score: 656 });
    expect(text).toBe('WikiRun 2026-12-02 · won · 5 clicks · 94 s · 656 pts');
  });
  it('uses the singular for one click', () => {
    expect(build_share_text({ label: 'practice', status: 'abandoned', hops: 1, elapsed_ms: 2000, score: 0 })).toContain('1 click ·');
  });
  it('uses plain words, no emoji', () => {
    for (const status of ['won', 'lost', 'expired', 'abandoned', 'active'] as const) {
      const text = build_share_text({ label: 'practice', status, hops: 3, elapsed_ms: 48_000, score: 0 });
      expect(text).toMatch(/^[\x20-\x7e·]+$/);
    }
    expect(build_share_text({ label: 'practice', status: 'expired', hops: 3, elapsed_ms: 300_000, score: 0 })).toContain('· out of time ·');
  });
});

describe('result_subtitle', () => {
  it('only promises the streak for a finished daily', () => {
    expect(result_subtitle('daily', 'won')).toContain('counts for your streak');
    expect(result_subtitle('daily', 'expired')).toContain('counts for your streak');
    expect(result_subtitle(undefined, 'lost')).toContain('counts for your streak');
    expect(result_subtitle('daily', 'abandoned')).toContain('does not count for the streak');
    for (const status of ['won', 'expired', 'abandoned'] as const) {
      expect(result_subtitle('practice', status)).not.toMatch(/counts for your streak/);
    }
    expect(result_subtitle('practice', 'abandoned')).toContain('does not count as played');
  });
  it('has no trailing period', () => {
    for (const mode of ['daily', 'practice'] as const) {
      for (const status of ['won', 'lost', 'expired', 'abandoned'] as const) expect(result_subtitle(mode, status).endsWith('.')).toBe(false);
    }
  });
});

describe('titles', () => {
  it('normalises like MediaWiki main namespace', () => {
    expect(normalise_title('mojang_Studios')).toBe('Mojang Studios');
    expect(normalise_title('  New   York_City ')).toBe('New York City');
    expect(title_to_path('Mojang Studios')).toBe('Mojang_Studios');
  });
  it('builds permanent links to a revision', () => {
    expect(wikipedia_permanent_url('Mojang Studios', 42)).toBe('https://en.wikipedia.org/w/index.php?title=Mojang_Studios&oldid=42');
  });
});

describe('helpers', () => {
  it('extracts the UTC date', () => {
    expect(utc_date_of('2026-12-01T23:59:59Z')).toBe('2026-12-01');
  });
  it('creates v4 request ids', () => {
    expect(new_request_id()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
