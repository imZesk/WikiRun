import { describe, expect, it } from 'vitest';
import { build_profile_patch } from '../src/pages/settings_page';

describe('build_profile_patch', () => {
  const base = { display_name: 'Marco', bio: 'Hello', accent_color: 'teal', favorite_article: 'Ceuta', country_code: 'ES', region_code: 'ES-CE', showcase_medals: [] as string[] };

  it('ignores stray spaces, so the save bar closes after the server trims them', () => {
    expect(build_profile_patch(base, { ...base, bio: 'Hello ', display_name: ' Marco', favorite_article: 'Ceuta  ' })).toEqual({});
  });

  it('still sends real edits, trimmed', () => {
    expect(build_profile_patch(base, { ...base, bio: ' Hi there ' })).toEqual({ bio: 'Hi there' });
  });
});
