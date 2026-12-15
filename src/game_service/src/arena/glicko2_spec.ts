import { glicko2_period, glicko2_update, weighted_update } from './glicko2.js';

describe('glicko2', () => {
  it("matches Glickman's worked example (1500/200/0.06 vs three opponents, tau 0.5)", () => {
    const after = glicko2_period({ rating: 1500, rd: 200, vol: 0.06 }, [
      { opponent: { rating: 1400, rd: 30, vol: 0.06 }, score: 1 },
      { opponent: { rating: 1550, rd: 100, vol: 0.06 }, score: 0 },
      { opponent: { rating: 1700, rd: 300, vol: 0.06 }, score: 0 },
    ]);
    expect(after.rating).toBeCloseTo(1464.06, 1);
    expect(after.rd).toBeCloseTo(151.52, 1);
    expect(after.vol).toBeCloseTo(0.05999, 4);
  });

  it('a win raises, a loss lowers, a draw against an equal opponent barely moves the rating; rd always shrinks', () => {
    const player = { rating: 1200, rd: 350, vol: 0.06 };
    const equal = { rating: 1200, rd: 350, vol: 0.06 };
    const win = glicko2_update(player, equal, 1);
    const loss = glicko2_update(player, equal, 0);
    const draw = glicko2_update(player, equal, 0.5);
    expect(win.rating).toBeGreaterThan(1200);
    expect(loss.rating).toBeLessThan(1200);
    expect(Math.abs(draw.rating - 1200)).toBeLessThan(0.001);
    expect(win.rating - 1200).toBeCloseTo(1200 - loss.rating, 6);
    for (const r of [win, loss, draw]) expect(r.rd).toBeLessThan(350);
  });

  it('beating a stronger opponent is worth more than beating a weaker one', () => {
    const player = { rating: 1500, rd: 100, vol: 0.06 };
    const strong = glicko2_update(player, { rating: 1800, rd: 60, vol: 0.06 }, 1);
    const weak = glicko2_update(player, { rating: 1200, rd: 60, vol: 0.06 }, 1);
    expect(strong.rating - 1500).toBeGreaterThan(weak.rating - 1500);
  });

  it('weighted_update applies half of the rating delta but the full rd/vol update (AI matches)', () => {
    const player = { rating: 1300, rd: 200, vol: 0.06 };
    const bot = { rating: 1310, rd: 60, vol: 0.06 };
    const full = glicko2_update(player, bot, 1);
    const half = weighted_update(player, bot, 1, 0.5);
    expect(half.rating - 1300).toBeCloseTo((full.rating - 1300) / 2, 9);
    expect(half.rd).toBe(full.rd);
    expect(half.vol).toBe(full.vol);
    expect(weighted_update(player, bot, 1).rating).toBe(full.rating);
  });
});
