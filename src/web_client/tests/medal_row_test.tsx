import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { medal } from '../src/api/social_types';
import { MedalRow } from '../src/components/app/medal_row';

const medals: medal[] = [
  { medal_id: 'achievement_first_win', kind: 'achievement', label: 'First win', icon_url: '/medals/achievement_first_win.svg' },
  { medal_id: 'verified', kind: 'verified', label: 'Verified', icon_url: '/medals/verified.svg' },
  { medal_id: 'region_es-ce', kind: 'region', label: 'Ceuta', icon_url: '/flags/regions/es/es-ce.svg' },
  { medal_id: 'country_es', kind: 'country', label: 'Spain', icon_url: '/flags/countries/4x3/es.svg' },
  { medal_id: 'streak_flame_7', kind: 'streak', label: '7-day streak', icon_url: '/medals/streak_flame_7.svg' },
];

describe('MedalRow', () => {
  it('shows flags first, then verified, streak and achievements, each named', () => {
    render(<MedalRow medals={medals} />);
    const images = screen.getAllByRole('img');
    expect(images.map((image) => image.getAttribute('alt'))).toEqual(['Spain', 'Ceuta', 'Verified', '7-day streak', 'First win']);
    expect(images[0]?.getAttribute('src')).toBe('/flags/countries/4x3/es.svg');
  });

  it('draws flags at 4:3 and pixel medals square at the requested size', () => {
    render(<MedalRow medals={medals} size={20} />);
    const flag = screen.getByAltText('Spain');
    const verified = screen.getByAltText('Verified');
    expect([flag.getAttribute('width'), flag.getAttribute('height')]).toEqual(['27', '15']);
    expect([verified.getAttribute('width'), verified.getAttribute('height')]).toEqual(['20', '20']);
  });

  it('folds the overflow into a +N tile', () => {
    render(<MedalRow medals={medals} max={3} />);
    expect(screen.getAllByRole('img')).toHaveLength(3);
    expect(screen.getByText('+2')).toBeTruthy();
  });

  it('is a labelled list', () => {
    render(<MedalRow medals={medals.slice(0, 1)} label="Medals of marco" />);
    expect(screen.getByRole('list', { name: 'Medals of marco' })).toBeTruthy();
  });
});
