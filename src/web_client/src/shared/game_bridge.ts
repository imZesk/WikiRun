// postMessage contract between the modern shell (parent page) and the retro game
// window (game.html in a same-origin iframe). Every message carries a channel tag and
// is only accepted from the expected window and origin.

export const game_channel = 'wikirun_game_v1';

export type game_event =
  | { kind: 'ready'; attempt_id: string }
  | { kind: 'state'; attempt_id: string; hops: number; remaining_ms: number; current_title: string; target_title: string; mode: string; status: string }
  | { kind: 'finished'; attempt_id: string; status: string }
  | { kind: 'navigate'; path: string }
  | { kind: 'error'; attempt_id: string; message: string }
  /** The player pressed Give up: the shell asks with its own dialog and answers with give_up_answer */
  | { kind: 'give_up_request'; attempt_id: string }
  | replay_state_event;

/** Replay window -> shell, several times a second while playing and after every change. */
export interface replay_state_event {
  kind: 'replay_state';
  attempt_id: string;
  phase: replay_phase;
  playing: boolean;
  /** Position on the race clock, in milliseconds since the start of the race. */
  position_ms: number;
  duration_ms: number;
  /** 0 = start article, i = after the i-th click. */
  step_index: number;
  step_count: number;
  speed: replay_speed;
  /** Set when phase is "error" (e.g. the spoiler rule: status_code 403). */
  status_code?: number;
  message?: string;
}

export type replay_phase = 'loading' | 'ready' | 'ended' | 'error';
export const replay_speeds = [1, 2, 4] as const;
export type replay_speed = (typeof replay_speeds)[number];

/** Shell -> replay window. */
export type replay_action =
  | { action: 'play' }
  | { action: 'pause' }
  | { action: 'restart' }
  | { action: 'seek'; position_ms: number }
  | { action: 'speed'; speed: replay_speed };

/**
 * Arena duels: the shell owns the server-synced match clock and pushes it into the game window
 * (`duel_clock`, after every poll), and tells it when the match is decided (`arena_finished`).
 */
export type duel_command = { kind: 'duel_clock'; remaining_ms: number } | { kind: 'arena_finished'; result: 'win' | 'loss' | 'draw' | null };

export type shell_command =
  | { kind: 'refresh' }
  | { kind: 'focus_article' }
  | { kind: 'give_up_answer'; confirmed: boolean }
  | ({ kind: 'replay_control' } & replay_action)
  | duel_command;

export interface game_message {
  channel: typeof game_channel;
  event: game_event;
}

export interface shell_message {
  channel: typeof game_channel;
  command: shell_command;
}

const event_kinds = new Set(['ready', 'state', 'finished', 'navigate', 'error', 'replay_state', 'give_up_request']);
const replay_phases = new Set<string>(['loading', 'ready', 'ended', 'error']);

const is_count = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const is_speed = (value: unknown): value is replay_speed => (replay_speeds as readonly unknown[]).includes(value);

/** Validates the shape of an incoming message (no trust in anything else). */
export function parse_game_message(data: unknown): game_event | null {
  if (!data || typeof data !== 'object') return null;
  const message = data as Partial<game_message>;
  if (message.channel !== game_channel || !message.event || typeof message.event !== 'object') return null;
  const event = message.event as { kind?: unknown };
  if (typeof event.kind !== 'string' || !event_kinds.has(event.kind)) return null;
  if (event.kind === 'navigate') {
    const path = (event as { path?: unknown }).path;
    // Only same-site absolute paths: no protocol-relative or scheme URLs.
    // Backslashes and control characters are refused too: browsers read '/\host' as '//host'.
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || /[\\\u0000-\u001f]/.test(path)) return null;
  } else if (typeof (event as { attempt_id?: unknown }).attempt_id !== 'string') {
    return null;
  } else if (event.kind === 'replay_state') {
    const state = event as Partial<replay_state_event>;
    if (
      typeof state.phase !== 'string' ||
      !replay_phases.has(state.phase) ||
      typeof state.playing !== 'boolean' ||
      !is_count(state.position_ms) ||
      !is_count(state.duration_ms) ||
      !is_count(state.step_index) ||
      !is_count(state.step_count) ||
      !is_speed(state.speed)
    ) {
      return null;
    }
  }
  return message.event as game_event;
}

export interface game_listener_options {
  /** The iframe's window; messages from any other source are ignored. */
  get_source: () => Window | null | undefined;
  origin?: string;
  on_event: (event: game_event) => void;
}

/** Parent side: subscribe to the game window. Returns the unsubscribe function. */
export function listen_to_game(target: Window, options: game_listener_options): () => void {
  const expected_origin = options.origin ?? target.location.origin;
  const handler = (message: MessageEvent): void => {
    if (message.origin !== expected_origin) return;
    const source = options.get_source();
    if (!source || message.source !== source) return;
    const event = parse_game_message(message.data);
    if (event) options.on_event(event);
  };
  target.addEventListener('message', handler);
  return () => target.removeEventListener('message', handler);
}

/** Game side: tell the embedding shell something happened. No-op when not embedded. */
export function post_to_shell(event: game_event, parent_window: Window | null = typeof window !== 'undefined' ? window.parent : null): boolean {
  if (!parent_window || parent_window === window) return false;
  const message: game_message = { channel: game_channel, event };
  parent_window.postMessage(message, window.location.origin);
  return true;
}

export function parse_shell_message(data: unknown): shell_command | null {
  if (!data || typeof data !== 'object') return null;
  const message = data as Partial<shell_message>;
  if (message.channel !== game_channel || !message.command || typeof message.command !== 'object') return null;
  const command = message.command as { kind?: unknown; action?: unknown; position_ms?: unknown; speed?: unknown; confirmed?: unknown };
  if (command.kind === 'refresh' || command.kind === 'focus_article') return { kind: command.kind };
  if (command.kind === 'give_up_answer') return { kind: 'give_up_answer', confirmed: (command as { confirmed?: unknown }).confirmed === true };
  if (command.kind === 'duel_clock') {
    const remaining_ms = (command as { remaining_ms?: unknown }).remaining_ms;
    return is_count(remaining_ms) ? { kind: 'duel_clock', remaining_ms } : null;
  }
  if (command.kind === 'arena_finished') {
    const result = (command as { result?: unknown }).result;
    return { kind: 'arena_finished', result: result === 'win' || result === 'loss' || result === 'draw' ? result : null };
  }
  if (command.kind !== 'replay_control') return null;
  switch (command.action) {
    case 'play':
    case 'pause':
    case 'restart':
      return { kind: 'replay_control', action: command.action };
    case 'seek':
      return is_count(command.position_ms) ? { kind: 'replay_control', action: 'seek', position_ms: command.position_ms } : null;
    case 'speed':
      return is_speed(command.speed) ? { kind: 'replay_control', action: 'speed', speed: command.speed } : null;
    default:
      return null;
  }
}

/** Parent side: send a command to the game window (same origin only). */
export function post_to_game(frame_window: Window | null | undefined, command: shell_command): boolean {
  if (!frame_window) return false;
  const message: shell_message = { channel: game_channel, command };
  frame_window.postMessage(message, window.location.origin);
  return true;
}

export function game_url(attempt_id: string, duel_match_id?: string): string {
  const base = `/game.html?attempt_id=${encodeURIComponent(attempt_id)}`;
  return duel_match_id ? `${base}&duel=${encodeURIComponent(duel_match_id)}` : base;
}

export function replay_game_url(attempt_id: string): string {
  return `/game.html?replay=${encodeURIComponent(attempt_id)}`;
}
