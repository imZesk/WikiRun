// Ranked arena classes, named after Wikipedia's article quality scale. Mirrors game_service:
// the hidden Glicko-2 rating is shown as display_rating = max(0, round(rating - 2 * rd)).

export const arena_rank_ids = ['unranked', 'stub', 'start', 'c_class', 'b_class', 'good', 'a_class', 'featured'] as const;
export type arena_rank_id = (typeof arena_rank_ids)[number];
export type arena_class_id = Exclude<arena_rank_id, 'unranked'>;

export interface arena_rank_class {
  rank_id: arena_class_id;
  label: string;
  min_display_rating: number;
}

/** Ascending, each class starts at its min display rating. */
export const arena_rank_table: readonly arena_rank_class[] = [
  { rank_id: 'stub', label: 'Stub', min_display_rating: 0 },
  { rank_id: 'start', label: 'Start', min_display_rating: 400 },
  { rank_id: 'c_class', label: 'C-class', min_display_rating: 800 },
  { rank_id: 'b_class', label: 'B-class', min_display_rating: 1200 },
  { rank_id: 'good', label: 'Good article', min_display_rating: 1600 },
  { rank_id: 'a_class', label: 'A-class', min_display_rating: 2000 },
  { rank_id: 'featured', label: 'Featured', min_display_rating: 2400 },
];

export const placement_matches = 5;
export const glicko_start = { rating: 1200, rd: 350, vol: 0.06 } as const;

const rank_labels: Record<arena_rank_id, string> = {
  unranked: 'Unranked',
  stub: 'Stub',
  start: 'Start',
  c_class: 'C-class',
  b_class: 'B-class',
  good: 'Good article',
  a_class: 'A-class',
  featured: 'Featured',
};

export function is_arena_rank_id(value: unknown): value is arena_rank_id {
  return typeof value === 'string' && (arena_rank_ids as readonly string[]).includes(value);
}

export function rank_label(rank_id: string): string {
  return is_arena_rank_id(rank_id) ? rank_labels[rank_id] : rank_labels.unranked;
}

/** Order on the quality scale: unranked 0, stub 1 … featured 7. */
export function rank_order(rank_id: string): number {
  const index = (arena_rank_ids as readonly string[]).indexOf(rank_id);
  return index === -1 ? 0 : index;
}

export function display_rating_of(rating: number, rd: number): number {
  return Math.max(0, Math.round(rating - 2 * rd));
}

/** The class a display rating falls in (never "unranked": placement is decided separately). */
export function class_for_display(display_rating: number): arena_rank_class {
  let found = arena_rank_table[0]!;
  for (const entry of arena_rank_table) {
    if (display_rating >= entry.min_display_rating) found = entry;
  }
  return found;
}

/** The rank shown for a player: unranked while placement matches remain. */
export function rank_id_for(display_rating: number, placement_left: number): arena_rank_id {
  return placement_left > 0 ? 'unranked' : class_for_display(display_rating).rank_id;
}

export function next_class(rank_id: string): arena_rank_class | null {
  const index = arena_rank_table.findIndex((entry) => entry.rank_id === rank_id);
  if (index === -1) return null;
  return arena_rank_table[index + 1] ?? null;
}

export interface rank_progress {
  /** 0..100 through the current class; 100 at Featured. */
  percent: number;
  next: arena_rank_class | null;
  points_to_next: number;
}

/** Progress from the bottom of the current class to the next one. */
export function progress_to_next(display_rating: number): rank_progress {
  const current = class_for_display(display_rating);
  const next = next_class(current.rank_id);
  if (!next) return { percent: 100, next: null, points_to_next: 0 };
  const span = next.min_display_rating - current.min_display_rating;
  const into = Math.max(0, display_rating - current.min_display_rating);
  return { percent: Math.min(100, Math.round((into / span) * 100)), next, points_to_next: Math.max(0, next.min_display_rating - display_rating) };
}

/** "Placement 2/5": matches played out of the five placement games. */
export function placement_text(placement_left: number): string {
  const played = Math.min(placement_matches, Math.max(0, placement_matches - placement_left));
  return `Placement ${played}/${placement_matches}`;
}

export function rank_icon_url(rank_id: string): string {
  return `/images/ranks/rank_${is_arena_rank_id(rank_id) ? rank_id : 'unranked'}.svg`;
}

/** "+18", "−7", "±0" (true minus sign). */
export function format_delta(delta: number): string {
  const rounded = Math.round(delta);
  if (rounded > 0) return `+${rounded}`;
  if (rounded < 0) return `−${Math.abs(rounded)}`;
  return '±0';
}

/** A class-up moment: the shown rank moved up the scale (leaving placement counts). */
export function is_class_up(before_rank_id: string, after_rank_id: string): boolean {
  return rank_order(after_rank_id) > rank_order(before_rank_id);
}

export function is_class_down(before_rank_id: string, after_rank_id: string): boolean {
  return before_rank_id !== 'unranked' && rank_order(after_rank_id) < rank_order(before_rank_id);
}

/** Short title for a rank view: "Featured #12", "B-class", "Placement 2/5". */
export function rank_caption(view: { rank_id: string; label?: string; placement_left: number; featured_position: number | null }): string {
  if (view.rank_id === 'unranked' || view.placement_left > 0) return placement_text(view.placement_left);
  const label = view.label || rank_label(view.rank_id);
  return view.rank_id === 'featured' && view.featured_position ? `${label} #${view.featured_position}` : label;
}
