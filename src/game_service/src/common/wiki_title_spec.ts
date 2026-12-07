import { normalize_title, same_title, title_path_segment } from './wiki_title.js';

describe('wiki_title', () => {
  it('normalises underscores, whitespace and the first letter', () => {
    expect(normalize_title('minecraft_(video_game)')).toBe('Minecraft (video game)');
    expect(normalize_title('  Mojang   Studios ')).toBe('Mojang Studios');
    expect(normalize_title('éire')).toBe('Éire');
    expect(normalize_title('')).toBe('');
  });
  it('drops in-page fragments', () => {
    expect(normalize_title('Sweden#History')).toBe('Sweden');
  });
  it('keeps the rest of the title case-sensitive', () => {
    expect(same_title('iPhone', 'IPhone')).toBe(true);
    expect(same_title('Sweden', 'SWEDEN')).toBe(false);
    expect(same_title('New_York_City', 'New York City')).toBe(true);
  });
  it('builds a percent-encoded path segment with underscores', () => {
    expect(title_path_segment('AC/DC')).toBe('AC%2FDC');
    expect(title_path_segment('Minecraft (video game)')).toBe('Minecraft_(video_game)');
    expect(title_path_segment('Café?')).toBe('Caf%C3%A9%3F');
  });
});
