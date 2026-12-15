// Static catalog of the themed daily challenges. Same ids in every service (knowledge_service
// app/challenge/themes.py, social_service app/data/themes.json); the order is the display order.
export interface theme_def {
  theme: string;
  label: string;
  description: string;
}

export const DEFAULT_THEME = 'general';

export const THEMES: readonly theme_def[] = [
  { theme: 'general', label: 'General', description: 'Anything goes: the classic daily race' },
  { theme: 'video_games', label: 'Video games', description: 'Consoles, studios, characters and the games themselves' },
  { theme: 'pop_culture', label: 'Pop culture', description: 'Films, TV, music and the people behind them' },
  { theme: 'science_nature', label: 'Science & nature', description: 'Animals, plants, physics, space and inventions' },
  { theme: 'history_geography', label: 'History & geography', description: 'Countries, cities, empires and the people who shaped them' },
];

export const THEME_IDS: string[] = THEMES.map((t) => t.theme);

export function is_theme(value: unknown): value is string {
  return typeof value === 'string' && THEME_IDS.includes(value);
}

/** Human label of a theme id; unknown or missing ids are treated as general (rows written before themes existed). */
export function theme_label(theme: string | null | undefined): string {
  return THEMES.find((t) => t.theme === theme)?.label ?? THEMES[0].label;
}

export function theme_or_default(theme: string | null | undefined): string {
  return is_theme(theme) ? theme : DEFAULT_THEME;
}

/** SQL CASE expression mapping a theme column to its label (outbox payloads built in SQL). */
export function theme_label_sql(column: string): string {
  const cases = THEMES.map((t) => `WHEN '${t.theme}' THEN '${t.label.replace(/'/g, "''")}'`).join(' ');
  return `(CASE ${column} ${cases} ELSE '${THEMES[0].label}' END)`;
}
