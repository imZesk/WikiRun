// The themed daily races: one ranked race per theme per UTC day. The catalog mirrors
// GET /api/themes (the server stays the source of truth for labels); the icon is client-only.
import { Atom, Compass, FilmStrip, GameController, GlobeHemisphereWest, type IconComponent } from 'koala-icons';

export const theme_ids = ['general', 'video_games', 'pop_culture', 'science_nature', 'history_geography'] as const;
export type theme_id = (typeof theme_ids)[number];

export const default_theme: theme_id = 'general';

export interface theme_info {
  id: theme_id;
  label: string;
  /** One word, for tight tab rows like the landing panel */
  short_label: string;
  description: string;
  icon: IconComponent;
}

export const theme_catalog: Record<theme_id, theme_info> = {
  general: { id: 'general', label: 'General', short_label: 'General', description: 'Anything goes: the classic daily race', icon: Compass },
  video_games: { id: 'video_games', label: 'Video games', short_label: 'Games', description: 'Consoles, studios, characters and the games themselves', icon: GameController },
  pop_culture: { id: 'pop_culture', label: 'Pop culture', short_label: 'Pop', description: 'Films, TV, music and the people behind them', icon: FilmStrip },
  science_nature: { id: 'science_nature', label: 'Science & nature', short_label: 'Science', description: 'Animals, plants, physics, space and inventions', icon: Atom },
  history_geography: { id: 'history_geography', label: 'History & geography', short_label: 'History', description: 'Countries, cities, empires and the people who shaped them', icon: GlobeHemisphereWest },
};

export const theme_list: theme_info[] = theme_ids.map((id) => theme_catalog[id]);

export function is_theme_id(value: unknown): value is theme_id {
  return typeof value === 'string' && (theme_ids as readonly string[]).includes(value);
}

/** Catalog entry of a theme, falling back to General for unknown or missing ids. */
export function theme_of(value: string | null | undefined): theme_info {
  return is_theme_id(value) ? theme_catalog[value] : theme_catalog[default_theme];
}

/** Label for a theme the server sent: its own label wins, then the catalog. */
export function theme_label_of(value: string | null | undefined, server_label?: string | null): string {
  if (server_label) return server_label;
  return is_theme_id(value) ? theme_catalog[value].label : theme_catalog[default_theme].label;
}

export const theme_storage_key = 'wikirun_daily_theme';

export function read_saved_theme(storage: Pick<Storage, 'getItem'> | null = safe_storage()): theme_id | null {
  try {
    const value = storage?.getItem(theme_storage_key);
    return is_theme_id(value) ? value : null;
  } catch {
    return null;
  }
}

export function save_theme(theme: theme_id, storage: Pick<Storage, 'setItem'> | null = safe_storage()): void {
  try {
    storage?.setItem(theme_storage_key, theme);
  } catch {
    /* private mode or blocked storage: the choice simply is not remembered */
  }
}

/** The theme to show: a valid ?theme= wins, then the last saved choice, then General. */
export function resolve_theme(url_value: string | null | undefined, saved: theme_id | null): theme_id {
  if (is_theme_id(url_value)) return url_value;
  return saved ?? default_theme;
}

function safe_storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
