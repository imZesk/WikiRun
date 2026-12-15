// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { api_client, set_transport, type transport_request } from '../src/api/api_client';
import { clear_session, save_session } from '../src/api/auth_store';
import { social_api } from '../src/api/social_api';
import { ThemeTabs } from '../src/components/app/theme_tabs';
import { use_theme_choice } from '../src/hooks/use_theme_choice';
import {
  default_theme,
  is_theme_id,
  read_saved_theme,
  resolve_theme,
  save_theme,
  theme_catalog,
  theme_ids,
  theme_label_of,
  theme_list,
  theme_of,
  theme_storage_key,
} from '../src/shared/themes';

describe('theme catalog', () => {
  it('lists the five themes in the server order with their labels', () => {
    expect(theme_ids).toEqual(['general', 'video_games', 'pop_culture', 'science_nature', 'history_geography']);
    expect(theme_list.map((theme) => theme.label)).toEqual(['General', 'Video games', 'Pop culture', 'Science & nature', 'History & geography']);
    expect(default_theme).toBe('general');
  });

  it('gives every theme one icon and a short description without a trailing period', () => {
    for (const theme of theme_list) {
      expect(typeof theme.icon === 'function' || typeof theme.icon === 'object').toBe(true);
      expect(theme.description.length).toBeGreaterThan(10);
      expect(theme.description.endsWith('.')).toBe(false);
    }
    expect(new Set(theme_list.map((theme) => theme.icon)).size).toBe(theme_list.length);
  });

  it('validates ids and falls back to General for unknown ones', () => {
    expect(is_theme_id('video_games')).toBe(true);
    expect(is_theme_id('cooking')).toBe(false);
    expect(is_theme_id(null)).toBe(false);
    expect(theme_of('pop_culture')).toBe(theme_catalog.pop_culture);
    expect(theme_of('cooking').id).toBe('general');
    expect(theme_of(undefined).id).toBe('general');
  });

  it('prefers the label the server sent', () => {
    expect(theme_label_of('science_nature')).toBe('Science & nature');
    expect(theme_label_of('science_nature', 'Science and nature')).toBe('Science and nature');
    expect(theme_label_of(undefined)).toBe('General');
  });
});

describe('theme selection', () => {
  beforeEach(() => window.localStorage.clear());

  it('resolves the URL param first, then the saved theme, then General', () => {
    expect(resolve_theme('pop_culture', 'video_games')).toBe('pop_culture');
    expect(resolve_theme('nonsense', 'video_games')).toBe('video_games');
    expect(resolve_theme(null, 'history_geography')).toBe('history_geography');
    expect(resolve_theme(null, null)).toBe('general');
  });

  it('persists the last chosen theme and ignores garbage in storage', () => {
    expect(read_saved_theme()).toBeNull();
    save_theme('science_nature');
    expect(window.localStorage.getItem(theme_storage_key)).toBe('science_nature');
    expect(read_saved_theme()).toBe('science_nature');
    window.localStorage.setItem(theme_storage_key, 'cooking');
    expect(read_saved_theme()).toBeNull();
  });

  it('survives storage that throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(read_saved_theme(broken)).toBeNull();
    expect(() => save_theme('video_games', broken)).not.toThrow();
  });

  function wrapper_at(url: string) {
    return ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>;
  }

  it('reads ?theme= from the URL over the saved choice', () => {
    save_theme('video_games');
    const { result } = renderHook(() => use_theme_choice(), { wrapper: wrapper_at('/?theme=pop_culture') });
    expect(result.current[0]).toBe('pop_culture');
  });

  it('falls back to the saved choice and writes URL and storage when choosing', () => {
    save_theme('history_geography');
    const { result } = renderHook(() => ({ choice: use_theme_choice(), location: useLocation() }), { wrapper: wrapper_at('/leaderboards?tab=today') });
    expect(result.current.choice[0]).toBe('history_geography');
    act(() => result.current.choice[1]('video_games'));
    expect(result.current.choice[0]).toBe('video_games');
    expect(result.current.location.search).toBe('?tab=today&theme=video_games');
    expect(read_saved_theme()).toBe('video_games');
  });
});

describe('ThemeTabs', () => {
  it('renders the five themes as tabs, marks finished ones and switches on click', () => {
    const chosen: string[] = [];
    render(<ThemeTabs value="general" on_change={(next) => chosen.push(next)} done={new Set(['general', 'pop_culture'])} label="Themes" />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent?.replace('(finished today)', '').trim())).toEqual(theme_list.map((theme) => theme.label));
    expect(screen.getByRole('tablist', { name: 'Themes' })).toBeTruthy();
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByText('(finished today)')).toHaveLength(2);
    fireEvent.mouseDown(tabs[1]!, { button: 0 });
    expect(new Set(chosen)).toEqual(new Set(['video_games']));
  });

  it('adds an Any tab for practice', () => {
    render(<ThemeTabs value="any" on_change={() => undefined} any_label="Any theme" />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(6);
    expect(tabs[0]?.textContent).toBe('Any theme');
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
  });
});

describe('themed API calls', () => {
  afterEach(() => clear_session());

  it('sends the theme on today, today/all, leaderboard, finishers and attempts', async () => {
    const payload = btoa(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '');
    save_session(`e30.${payload}.sig`, { user_id: 'u1', nickname: 'tester' });
    const seen: transport_request[] = [];
    set_transport(async (request) => {
      seen.push(request);
      return { status: 200, body: { items: [] } };
    });
    await api_client.get_themes();
    await api_client.get_today_challenge('video_games');
    await api_client.get_today_all();
    await api_client.get_leaderboard(undefined, 50, 'pop_culture');
    await social_api.get_today_finishers('science_nature');
    await api_client.create_attempt('daily', 'history_geography');
    await api_client.create_attempt('practice');
    expect(seen.map((request) => `${request.method} ${request.path}`)).toEqual([
      'GET /themes',
      'GET /challenges/today?theme=video_games',
      'GET /challenges/today/all',
      'GET /leaderboard?theme=pop_culture&limit=50',
      'GET /leaderboards/today_finishers?theme=science_nature',
      'POST /attempts',
      'POST /attempts',
    ]);
    expect(seen[5]?.body).toEqual({ mode: 'daily', theme: 'history_geography' });
    expect(seen[6]?.body).toEqual({ mode: 'practice' });
  });
});
