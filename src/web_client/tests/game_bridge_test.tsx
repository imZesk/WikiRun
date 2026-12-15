import { describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { game_channel, game_url, listen_to_game, parse_game_message, parse_shell_message, post_to_shell } from '../src/shared/game_bridge';
import { use_game_bridge } from '../src/hooks/use_game_bridge';

const message = (event: unknown) => ({ channel: game_channel, event });

describe('game bridge: message validation', () => {
  it('accepts well-formed events', () => {
    expect(parse_game_message(message({ kind: 'finished', attempt_id: 'a1', status: 'won' }))).toEqual({ kind: 'finished', attempt_id: 'a1', status: 'won' });
    expect(parse_game_message(message({ kind: 'navigate', path: '/u/marco' }))).toEqual({ kind: 'navigate', path: '/u/marco' });
  });

  it('rejects other channels, unknown kinds and missing ids', () => {
    expect(parse_game_message({ channel: 'other', event: { kind: 'ready', attempt_id: 'a' } })).toBeNull();
    expect(parse_game_message(message({ kind: 'explode', attempt_id: 'a' }))).toBeNull();
    expect(parse_game_message(message({ kind: 'finished' }))).toBeNull();
    expect(parse_game_message('finished')).toBeNull();
    expect(parse_game_message(null)).toBeNull();
  });

  it('only lets the game navigate to same-site paths', () => {
    expect(parse_game_message(message({ kind: 'navigate', path: 'https://evil.example' }))).toBeNull();
    expect(parse_game_message(message({ kind: 'navigate', path: '//evil.example/x' }))).toBeNull();
    expect(parse_game_message(message({ kind: 'navigate', path: 'javascript:alert(1)' }))).toBeNull();
    expect(parse_game_message(message({ kind: 'navigate', path: '/\\evil.example' }))).toBeNull();
    expect(parse_game_message(message({ kind: 'navigate', path: '/\t/evil.example' }))).toBeNull();
  });

  it('parses shell commands and builds the iframe url', () => {
    expect(parse_shell_message({ channel: game_channel, command: { kind: 'refresh' } })).toEqual({ kind: 'refresh' });
    expect(parse_shell_message({ channel: game_channel, command: { kind: 'rm -rf' } })).toBeNull();
    expect(game_url('a b')).toBe('/game.html?attempt_id=a%20b');
  });
});

describe('game bridge: give up through the site dialog', () => {
  it('accepts a give-up request with an attempt id, and a strict boolean answer', () => {
    expect(parse_game_message(message({ kind: 'give_up_request', attempt_id: 'a1' }))).toEqual({ kind: 'give_up_request', attempt_id: 'a1' });
    expect(parse_game_message(message({ kind: 'give_up_request' }))).toBeNull();
    const shell = (command: unknown) => parse_shell_message({ channel: game_channel, command });
    expect(shell({ kind: 'give_up_answer', confirmed: true })).toEqual({ kind: 'give_up_answer', confirmed: true });
    expect(shell({ kind: 'give_up_answer', confirmed: 'yes' })).toEqual({ kind: 'give_up_answer', confirmed: false });
    expect(shell({ kind: 'give_up_answer' })).toEqual({ kind: 'give_up_answer', confirmed: false });
  });
});

describe('game bridge: listener', () => {
  it('ignores messages from another window or origin', () => {
    const on_event = vi.fn();
    const frame_window = {} as Window;
    const off = listen_to_game(window, { get_source: () => frame_window, origin: 'http://wikirun.test', on_event });
    const data = message({ kind: 'ready', attempt_id: 'a1' });
    window.dispatchEvent(new MessageEvent('message', { data, origin: 'http://evil.test', source: frame_window as unknown as MessageEventSource }));
    window.dispatchEvent(new MessageEvent('message', { data, origin: 'http://wikirun.test', source: window }));
    expect(on_event).not.toHaveBeenCalled();
    window.dispatchEvent(new MessageEvent('message', { data, origin: 'http://wikirun.test', source: frame_window as unknown as MessageEventSource }));
    expect(on_event).toHaveBeenCalledWith({ kind: 'ready', attempt_id: 'a1' });
    off();
    window.dispatchEvent(new MessageEvent('message', { data, origin: 'http://wikirun.test', source: frame_window as unknown as MessageEventSource }));
    expect(on_event).toHaveBeenCalledTimes(1);
  });

  it('posts to the parent with the channel tag and its own origin', () => {
    const parent_window = { postMessage: vi.fn() } as unknown as Window;
    expect(post_to_shell({ kind: 'finished', attempt_id: 'a1', status: 'won' }, parent_window)).toBe(true);
    expect(parent_window.postMessage).toHaveBeenCalledWith(message({ kind: 'finished', attempt_id: 'a1', status: 'won' }), window.location.origin);
    expect(post_to_shell({ kind: 'ready', attempt_id: 'a1' }, window)).toBe(false);
  });

  it('use_game_bridge keeps the state and reports the finish once per event', () => {
    const on_finished = vi.fn();
    let latest: ReturnType<typeof use_game_bridge> | null = null;
    const fake_frame_window = {} as Window;
    function Harness() {
      const ref = useRef<HTMLIFrameElement>({ contentWindow: fake_frame_window } as unknown as HTMLIFrameElement);
      latest = use_game_bridge(ref, 'a1', { on_finished });
      return null;
    }
    render(<Harness />);
    const send = (event: unknown) =>
      act(() => {
        window.dispatchEvent(new MessageEvent('message', { data: message(event), origin: window.location.origin, source: fake_frame_window as unknown as MessageEventSource }));
      });
    send({ kind: 'state', attempt_id: 'a1', hops: 2, remaining_ms: 200000, current_title: 'Mojang Studios', target_title: 'Stockholm', mode: 'daily', status: 'active' });
    expect(latest).toMatchObject({ ready: true, hops: 2, current_title: 'Mojang Studios', target_title: 'Stockholm' });
    send({ kind: 'state', attempt_id: 'other', hops: 9, remaining_ms: 1, current_title: 'X', target_title: 'Y', mode: 'daily', status: 'active' });
    expect(latest).toMatchObject({ hops: 2 });
    send({ kind: 'finished', attempt_id: 'a1', status: 'won' });
    expect(on_finished).toHaveBeenCalledWith('a1', 'won');
    expect(on_finished).toHaveBeenCalledTimes(1);
  });
});
