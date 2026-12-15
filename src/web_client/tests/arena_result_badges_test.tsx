// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { arena_history_row } from '../src/api/arena_types';
import { ArenaHistoryList, ResultBadge } from '../src/components/app/arena_parts';

const row = (patch: Partial<arena_history_row>): arena_history_row => ({
  match_id: 'm1',
  finished_at: new Date().toISOString(),
  kind: 'bot',
  opponent: { nickname: 'wikibot', display_name: 'WikiBot', avatar_url: null, kind: 'bot' },
  result: 'draw',
  delta: 0,
  clicks: 0,
  opponent_clicks: 0,
  start_title: 'Minecraft',
  target_title: 'Stockholm',
  ...patch,
});

describe('arena result badges', () => {
  it('shows a no contest as such, not as a draw', () => {
    render(<ResultBadge result="draw" reason="cancelled" />);
    expect(screen.getByText('No contest')).toBeTruthy();
    expect(screen.queryByText('Draw')).toBeNull();
  });

  it('marks unrated history rows instead of showing a +0 delta', () => {
    render(
      <MemoryRouter>
        <ArenaHistoryList rows={[row({ match_id: 'a', rated: false, reason: 'cancelled' }), row({ match_id: 'b', result: 'win', rated: false, reason: 'arrived' })]} />
      </MemoryRouter>,
    );
    expect(screen.getAllByText('No contest').length).toBe(2);
    expect(screen.getByText('Unrated')).toBeTruthy();
    expect(screen.queryByText('+0')).toBeNull();
  });
});
