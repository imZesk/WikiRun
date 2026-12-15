import {
  bot_offset,
  bot_rating,
  bot_skill,
  bot_think_ms,
  BOT_WIN_DISPLAY_CAP,
  display_rating,
  find_pairs,
  match_theme,
  rank_view,
  rate_player,
  rating_window,
  result_for_slot,
  START_RATING,
  time_end_winner,
} from './arena_rules.js';
import { glicko2_update } from './glicko2.js';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const ago = (s: number) => new Date(NOW.getTime() - s * 1000);

describe('arena ranks', () => {
  it('display_rating = max(0, round(rating - 2*rd))', () => {
    expect(display_rating(1200, 350)).toBe(500);
    expect(display_rating(300, 350)).toBe(0);
    expect(display_rating(1650.4, 25)).toBe(1600);
  });

  it('maps display ratings to Wikipedia quality classes', () => {
    const ids = [0, 399, 400, 800, 1200, 1600, 2000, 2399, 2400, 3000].map((d) => rank_view(d, 0).rank_id);
    expect(ids).toEqual(['stub', 'stub', 'start', 'c_class', 'b_class', 'good', 'a_class', 'a_class', 'featured', 'featured']);
    expect(rank_view(1600, 0).label).toBe('Good article');
  });

  it('is unranked during placement and only featured players get a featured position', () => {
    expect(rank_view(2500, 3, 1)).toEqual({ rank_id: 'unranked', label: 'Placement 2/5', display_rating: 2500, placement_left: 3, featured_position: null });
    expect(rank_view(2500, 0, 7).featured_position).toBe(7);
    expect(rank_view(2000, 0, 7).featured_position).toBeNull();
  });
});

describe('arena ratings', () => {
  it('human vs human: standard Glicko-2, delta is on the display rating', () => {
    const a = { rating: 1300, rd: 120, vol: 0.06 };
    const b = { rating: 1250, rd: 150, vol: 0.06 };
    const out = rate_player(a, b, 'win', false);
    expect(out.after).toEqual(glicko2_update(a, b, 1));
    expect(out.display_before).toBe(1060);
    expect(out.delta).toBe(out.display_after - out.display_before);
    expect(out.delta).toBeGreaterThan(0);
  });

  it('human vs WikiBot counts at half weight on the rating, rd/vol normally', () => {
    const player = { rating: 1400, rd: 200, vol: 0.06 };
    const skill = bot_skill(player.rating);
    const bot = bot_rating(player.rating, bot_offset(skill));
    expect(bot.rd).toBe(60);
    const full = glicko2_update(player, bot, 1);
    const half = rate_player(player, bot, 'win', true);
    expect(half.after.rating - player.rating).toBeCloseTo((full.rating - player.rating) / 2, 9);
    expect(half.after.rd).toBe(full.rd);
    const loss = rate_player(player, bot, 'loss', true);
    expect(loss.after.rating).toBeLessThan(player.rating);
  });

  it('once placed, a loss never shows a positive delta and a win never a negative one', () => {
    const player = { rating: 1300, rd: 300, vol: 0.06 };
    const equal = { rating: 1300, rd: 300, vol: 0.06 };
    const raw_loss = rate_player(player, equal, 'loss', false);
    const shown = raw_loss.display_after - 50; // visible number sits below what rating - 2*rd would now give
    const loss = rate_player(player, equal, 'loss', false, shown, true);
    expect(loss.delta).toBeLessThanOrEqual(0);
    const strong = { rating: 900, rd: 60, vol: 0.06 };
    const win = rate_player({ rating: 1300, rd: 60, vol: 0.06 }, strong, 'win', false, 1300, true);
    expect(win.delta).toBeGreaterThanOrEqual(0);
    const placing = rate_player(player, equal, 'loss', false, shown, false);
    expect(placing.display_after).toBe(raw_loss.display_after);
  });

  it('once placed, a WikiBot win never lifts the display rating into Good article', () => {
    const player = { rating: 1800, rd: 60, vol: 0.06 };
    const bot = bot_rating(1800, 90);
    const capped = rate_player(player, bot, 'win', true, 1580, true);
    expect(capped.display_after).toBe(BOT_WIN_DISPLAY_CAP);
    expect(capped.delta).toBe(BOT_WIN_DISPLAY_CAP - 1580);
    const already_good = rate_player(player, bot, 'win', true, 1650, true);
    expect(already_good.display_after).toBe(1650);
    expect(already_good.delta).toBe(0);
    // people can still take you there, and placement matches are not capped
    expect(rate_player(player, { rating: 1900, rd: 60, vol: 0.06 }, 'win', false, 1580, true).display_after).toBeGreaterThan(BOT_WIN_DISPLAY_CAP);
    expect(rate_player({ rating: 2000, rd: 100, vol: 0.06 }, bot_rating(2000, 90), 'win', true, null, false).display_after).toBeGreaterThan(BOT_WIN_DISPLAY_CAP);
  });

  it('a new player starts at 1200/350/0.06 (display 500)', () => {
    expect(display_rating(START_RATING.rating, START_RATING.rd)).toBe(500);
  });
});

describe('WikiBot strength', () => {
  it('skill = clamp((rating - 600) / 1800, 0.15, 0.95), offset = round((skill - 0.5) * 200)', () => {
    expect(bot_skill(0)).toBe(0.15);
    expect(bot_skill(1500)).toBeCloseTo(0.5, 9);
    expect(bot_skill(5000)).toBe(0.95);
    expect(bot_offset(0.5)).toBe(0);
    expect(bot_offset(0.95)).toBe(90);
    expect(bot_offset(0.15)).toBe(-70);
  });

  it('thinks 5-14 s depending on skill, scaled for tests', () => {
    expect(bot_think_ms(0, () => 0.5)).toBe(14000);
    expect(bot_think_ms(1, () => 0.5)).toBe(5000);
    expect(bot_think_ms(0.5, () => 0.5, 0.1)).toBe(950);
    for (let i = 0; i < 50; i += 1) {
      const ms = bot_think_ms(Math.random());
      expect(ms).toBeGreaterThanOrEqual(4000);
      expect(ms).toBeLessThanOrEqual(15000);
    }
  });
});

describe('time end', () => {
  it('better proximity wins, then fewer clicks, else draw', () => {
    expect(time_end_winner([{ proximity: 'one_click', clicks: 9 }, { proximity: 'two_clicks', clicks: 2 }])).toBe(0);
    expect(time_end_winner([{ proximity: 'far', clicks: 1 }, { proximity: 'two_clicks', clicks: 7 }])).toBe(1);
    expect(time_end_winner([{ proximity: 'two_clicks', clicks: 4 }, { proximity: 'two_clicks', clicks: 3 }])).toBe(1);
    expect(time_end_winner([{ proximity: 'one_click', clicks: 3 }, { proximity: 'one_click', clicks: 3 }])).toBeNull();
    expect(result_for_slot(0, null)).toBe('draw');
    expect(result_for_slot(1, 1)).toBe('win');
    expect(result_for_slot(0, 1)).toBe('loss');
  });

  it('both far: a draw, unless exactly one player never clicked (that one loses)', () => {
    expect(time_end_winner([{ proximity: 'far', clicks: 4 }, { proximity: 'far', clicks: 3 }])).toBeNull();
    expect(time_end_winner([{ proximity: 'far', clicks: 3 }, { proximity: 'far', clicks: 3 }])).toBeNull();
    expect(time_end_winner([{ proximity: 'far', clicks: 0 }, { proximity: 'far', clicks: 12 }])).toBe(1);
    expect(time_end_winner([{ proximity: 'far', clicks: 1 }, { proximity: 'far', clicks: 0 }])).toBe(0);
    expect(time_end_winner([{ proximity: 'far', clicks: 0 }, { proximity: 'far', clicks: 0 }])).toBeNull();
    expect(result_for_slot(0, null)).toBe('draw');
    expect(result_for_slot(1, 1)).toBe('win');
    expect(result_for_slot(0, 1)).toBe('loss');
  });
});

describe('matchmaking', () => {
  it('rating window grows 25 points per second waited from 150', () => {
    expect(rating_window(NOW, NOW)).toBe(150);
    expect(rating_window(ago(10), NOW)).toBe(400);
  });

  it('pairs oldest first within the window and respects themes', () => {
    const pairs = find_pairs(
      [
        { user_id: 'a', theme: null, rating: 1200, joined_at: ago(1) },
        { user_id: 'b', theme: 'video_games', rating: 1290, joined_at: ago(3) },
        { user_id: 'c', theme: 'pop_culture', rating: 1210, joined_at: ago(2) },
        { user_id: 'd', theme: null, rating: 2400, joined_at: ago(0) },
      ],
      NOW,
    );
    expect(pairs.map(([x, y]) => [x.user_id, y.user_id])).toEqual([['b', 'a']]);
  });

  it('a long wait widens the window enough to pair distant ratings', () => {
    const entries = [
      { user_id: 'a', theme: null, rating: 1000, joined_at: ago(0) },
      { user_id: 'b', theme: null, rating: 1500, joined_at: ago(0) },
    ];
    expect(find_pairs(entries, NOW)).toHaveLength(0);
    expect(find_pairs([{ ...entries[0], joined_at: ago(15) }, entries[1]], NOW)).toHaveLength(1);
  });

  it('match theme: the chosen theme wins over any', () => {
    expect(match_theme(null, 'video_games')).toBe('video_games');
    expect(match_theme(null, null)).toBeNull();
  });
});
