// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { api_client, set_transport, type transport_request } from '../src/api/api_client';
import type { replay } from '../src/api/api_types';
import { dwell_for, find_clicked_links, jump_dwell_ms, lead_window, replay_duration, replay_view, step_index_at, step_offsets, type replay_state } from '../src/game/replay_view';
import { format_clock, plain_title } from '../src/shared/format_utils';
import { game_channel, parse_game_message, parse_shell_message, replay_game_url } from '../src/shared/game_bridge';

const data: replay = {
  attempt_id: 'r1',
  mode: 'practice',
  status: 'won',
  score: 846,
  hops: 3,
  elapsed_ms: 360,
  utc_date: '2026-12-02',
  started_at: '2026-12-02T10:00:00.000Z',
  finished_at: '2026-12-02T10:00:00.360Z',
  player: { user_id: 'u2', nickname: 'kenji_t' },
  challenge: { challenge_id: 'c1', start: { title: 'Pac-Man', display_title: 'Pac-Man' }, target: { title: 'Rembrandt', display_title: 'Rembrandt' } },
  steps: [
    { sequence: 1, from_title: 'Pac-Man', to_title: 'Germany', display_title: 'Germany', offset_ms: 120 },
    { sequence: 2, from_title: 'Germany', to_title: 'Netherlands', display_title: 'the <i>Netherlands</i>', offset_ms: 240 },
    { sequence: 3, from_title: 'Netherlands', to_title: 'Rembrandt', display_title: 'Rembrandt', offset_ms: 360 },
  ],
  shortest_route: [],
  shortest_hops: 2,
};

const link = (target: string, text = target) => `<a class="wr_link" href="#/wiki/${target}" data-wr_target="${target}">${text}</a>`;
const pages: Record<string, string> = {
  'Pac-Man': `<section><p>Made in Japan, sold in ${link('Germany')}.</p></section>`,
  Germany: `<section><p>Borders ${link('Netherlands', 'the Netherlands')} and ${link('France')}.</p></section>`,
  Netherlands: `<section><p>Painters: ${link('Rembrandt')}.</p></section>`,
  Rembrandt: '<section><p>Dutch painter.</p></section>',
};

describe('replay timing helpers', () => {
  it('maps the race clock to the article on screen', () => {
    const offsets = step_offsets(data);
    expect(offsets).toEqual([0, 120, 240, 360]);
    expect(step_index_at(offsets, 0)).toBe(0);
    expect(step_index_at(offsets, 119)).toBe(0);
    expect(step_index_at(offsets, 120)).toBe(1);
    expect(step_index_at(offsets, 10_000)).toBe(3);
    expect(replay_duration(data)).toBe(360);
    expect(replay_duration({ steps: [], elapsed_ms: 0 })).toBe(1);
  });

  it('marks the next link at most 1.2 s (real time) before the jump, never more than 60% of the gap', () => {
    const offsets = [0, 10_000, 10_500];
    expect(lead_window(offsets, 0, 1)).toBe(1200);
    expect(lead_window(offsets, 0, 4)).toBe(4800);
    expect(lead_window(offsets, 1, 1)).toBe(300);
    expect(lead_window(offsets, 2, 1)).toBe(0);
  });

  it('finds the clicked link by data-wr_target, then by its text', () => {
    const root = document.createElement('div');
    root.innerHTML = `${link('Netherlands', 'the Netherlands')} ${link('Holland', 'Kingdom of the Netherlands')} ${link('France')}`;
    expect(find_clicked_links(root, { title: 'Netherlands', display_title: 'Netherlands' }).map((a) => a.textContent)).toEqual(['the Netherlands']);
    expect(find_clicked_links(root, { title: 'Kingdom of the Netherlands', display_title: '<i>Kingdom of the Netherlands</i>' })).toHaveLength(1);
    expect(find_clicked_links(root, { title: 'Spain', display_title: 'Spain' })).toHaveLength(0);
  });

  it('formats clocks and strips display-title markup', () => {
    expect(format_clock(65_900)).toBe('1:05');
    expect(format_clock(-5)).toBe('0:00');
    expect(plain_title('the <i>Netherlands</i> &amp; more')).toBe('the Netherlands & more');
  });
});

describe('replay bridge messages', () => {
  const state = { kind: 'replay_state', attempt_id: 'r1', phase: 'ready', playing: true, position_ms: 10, duration_ms: 360, step_index: 0, step_count: 3, speed: 2 };

  it('accepts well-formed replay_state events and rejects bad numbers or phases', () => {
    expect(parse_game_message({ channel: game_channel, event: state })).toEqual(state);
    expect(parse_game_message({ channel: game_channel, event: { ...state, position_ms: -1 } })).toBeNull();
    expect(parse_game_message({ channel: game_channel, event: { ...state, speed: 3 } })).toBeNull();
    expect(parse_game_message({ channel: game_channel, event: { ...state, phase: 'exploding' } })).toBeNull();
    expect(parse_game_message({ channel: game_channel, event: { ...state, duration_ms: Number.NaN } })).toBeNull();
  });

  it('parses replay_control commands strictly', () => {
    const command = (value: object) => parse_shell_message({ channel: game_channel, command: { kind: 'replay_control', ...value } });
    expect(command({ action: 'play' })).toEqual({ kind: 'replay_control', action: 'play' });
    expect(command({ action: 'seek', position_ms: 1500 })).toEqual({ kind: 'replay_control', action: 'seek', position_ms: 1500 });
    expect(command({ action: 'seek', position_ms: '1500' })).toBeNull();
    expect(command({ action: 'speed', speed: 4 })).toEqual({ kind: 'replay_control', action: 'speed', speed: 4 });
    expect(command({ action: 'speed', speed: 16 })).toBeNull();
    expect(command({ action: 'delete' })).toBeNull();
    expect(replay_game_url('a b')).toBe('/game.html?replay=a%20b');
  });
});

describe('replay_view', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('plays the race back read-only: marks the clicked link, jumps at the offsets, ends on the target', async () => {
    const seen: transport_request[] = [];
    set_transport(async (request) => {
      seen.push(request);
      if (request.path === '/replays/r1') return { status: 200, body: data };
      const title = new URL(request.path, 'http://x').searchParams.get('title') ?? '';
      return { status: 200, body: { title, display_title: title, revision_id: 1, html: pages[title] ?? '', source_url: '', license: 'CC BY-SA 4.0' } };
    });
    const container = document.createElement('main');
    document.body.appendChild(container);
    const states: replay_state[] = [];
    const controller = replay_view(container, 'r1', { on_state: (state) => states.push(state), on_navigate: () => undefined });

    const wait_for = async (check: () => boolean, ms = 3000): Promise<void> => {
      const until = Date.now() + ms;
      while (!check()) {
        if (Date.now() > until) throw new Error('timed out');
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    };

    await wait_for(() => container.querySelector('#wr_article a.wr_replay_next') !== null);
    expect(container.querySelector('#wr_first_heading')?.textContent).toBe('Pac-Man');
    expect(container.querySelector('a.wr_replay_next')?.getAttribute('data-wr_target')).toBe('Germany');

    // links are inert: a click is swallowed before anything else sees it
    const clicked = new MouseEvent('click', { bubbles: true, cancelable: true });
    container.querySelector('a.wr_replay_next')?.dispatchEvent(clicked);
    expect(clicked.defaultPrevented).toBe(true);

    // each jump holds ~1.4 s so the marked link is seen before the next article
    await wait_for(() => states.some((state) => state.phase === 'ended'), 9000);
    const last = states[states.length - 1]!;
    expect(last).toMatchObject({ phase: 'ended', playing: false, step_index: 3, step_count: 3, duration_ms: 360 });
    expect(container.querySelector('#wr_first_heading')?.textContent).toBe('Rembrandt');
    expect(container.querySelector('#wr_replay_finale')?.textContent).toContain('@kenji_t reached Rembrandt in 3 clicks');
    expect(seen.map((request) => request.path)).toEqual(
      expect.arrayContaining(['/replays/r1', '/replays/r1/article?title=Pac-Man', '/replays/r1/article?title=Netherlands', '/replays/r1/article?title=Rembrandt']),
    );

    // seeking back shows the right article again, with its clicked link marked
    controller.command({ action: 'seek', position_ms: 130 });
    await wait_for(() => container.querySelector('#wr_first_heading')?.textContent === 'Germany' && container.querySelector('a.wr_replay_next') !== null);
    expect(container.querySelector('a.wr_replay_next')?.getAttribute('data-wr_target')).toBe('Netherlands');
    controller.dispose();
  }, 15000);

  it('holds each jump long enough to see the click, a little shorter at higher speeds', () => {
    expect(dwell_for(1)).toBe(jump_dwell_ms);
    expect(dwell_for(4)).toBe(Math.round(jump_dwell_ms / 2));
    expect(dwell_for(2)).toBeLessThan(dwell_for(1));
  });

  it('reports the spoiler rule (403) to the shell', async () => {
    set_transport(async () => ({ status: 403, body: { status_code: 403, error: 'forbidden', message: "Finish today's daily to watch today's replays" } }));
    const container = document.createElement('main');
    const states: replay_state[] = [];
    const controller = replay_view(container, 'r2', { on_state: (state) => states.push(state), on_navigate: () => undefined });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(states[states.length - 1]).toMatchObject({ phase: 'error', status_code: 403, message: "Finish today's daily to watch today's replays" });
    expect(container.textContent).toContain('Play today’s daily');
    controller.dispose();
  });

  it('requests replays with optional auth (public)', async () => {
    const seen: transport_request[] = [];
    set_transport(async (request) => {
      seen.push(request);
      return { status: 200, body: data };
    });
    await api_client.get_replay('r 1');
    await api_client.get_replay_article('r 1', 'Pac-Man & Co');
    expect(seen.map((request) => request.path)).toEqual(['/replays/r%201', '/replays/r%201/article?title=Pac-Man+%26+Co']);
  });
});
