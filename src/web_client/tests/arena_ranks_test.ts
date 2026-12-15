import { describe, expect, it } from 'vitest';
import {
  arena_rank_table,
  class_for_display,
  display_rating_of,
  format_delta,
  is_class_down,
  is_class_up,
  next_class,
  placement_text,
  progress_to_next,
  rank_caption,
  rank_icon_url,
  rank_id_for,
  rank_label,
  rank_order,
} from '../src/shared/arena_ranks';

describe('arena ranks', () => {
  it('derives the display rating from rating and rd, never below 0', () => {
    expect(display_rating_of(1200, 350)).toBe(500);
    expect(display_rating_of(1500, 70)).toBe(1360);
    expect(display_rating_of(400, 350)).toBe(0);
    expect(display_rating_of(1000.6, 0)).toBe(1001);
  });

  it('maps display ratings onto the article classes at their thresholds', () => {
    expect(class_for_display(0).rank_id).toBe('stub');
    expect(class_for_display(399).rank_id).toBe('stub');
    expect(class_for_display(400).rank_id).toBe('start');
    expect(class_for_display(799).rank_id).toBe('start');
    expect(class_for_display(800).rank_id).toBe('c_class');
    expect(class_for_display(1200).rank_id).toBe('b_class');
    expect(class_for_display(1600).rank_id).toBe('good');
    expect(class_for_display(2000).rank_id).toBe('a_class');
    expect(class_for_display(2400).rank_id).toBe('featured');
    expect(class_for_display(9999).rank_id).toBe('featured');
    expect(arena_rank_table.map((entry) => entry.label)).toEqual(['Stub', 'Start', 'C-class', 'B-class', 'Good article', 'A-class', 'Featured']);
  });

  it('shows unranked while placement matches remain', () => {
    expect(rank_id_for(2500, 1)).toBe('unranked');
    expect(rank_id_for(2500, 0)).toBe('featured');
    expect(placement_text(5)).toBe('Placement 0/5');
    expect(placement_text(3)).toBe('Placement 2/5');
    expect(placement_text(0)).toBe('Placement 5/5');
  });

  it('measures progress to the next class', () => {
    expect(progress_to_next(1400)).toEqual({ percent: 50, next: arena_rank_table[4], points_to_next: 200 });
    expect(progress_to_next(1200).percent).toBe(0);
    expect(progress_to_next(2600)).toEqual({ percent: 100, next: null, points_to_next: 0 });
    expect(next_class('featured')).toBeNull();
    expect(next_class('stub')?.rank_id).toBe('start');
    expect(next_class('unranked')).toBeNull();
  });

  it('orders ranks and detects class changes', () => {
    expect(rank_order('unranked')).toBe(0);
    expect(rank_order('featured')).toBe(7);
    expect(is_class_up('b_class', 'good')).toBe(true);
    expect(is_class_up('unranked', 'c_class')).toBe(true);
    expect(is_class_up('good', 'good')).toBe(false);
    expect(is_class_down('good', 'b_class')).toBe(true);
    expect(is_class_down('unranked', 'stub')).toBe(false);
  });

  it('formats deltas, labels, captions and medal paths', () => {
    expect(format_delta(18)).toBe('+18');
    expect(format_delta(-7)).toBe('−7');
    expect(format_delta(0.2)).toBe('±0');
    expect(rank_label('good')).toBe('Good article');
    expect(rank_label('nonsense')).toBe('Unranked');
    expect(rank_icon_url('c_class')).toBe('/images/ranks/rank_c_class.svg');
    expect(rank_icon_url('../x')).toBe('/images/ranks/rank_unranked.svg');
    expect(rank_caption({ rank_id: 'featured', label: 'Featured', placement_left: 0, featured_position: 4 })).toBe('Featured #4');
    expect(rank_caption({ rank_id: 'b_class', label: 'B-class', placement_left: 0, featured_position: null })).toBe('B-class');
    expect(rank_caption({ rank_id: 'unranked', label: 'Unranked', placement_left: 2, featured_position: null })).toBe('Placement 3/5');
  });
});
