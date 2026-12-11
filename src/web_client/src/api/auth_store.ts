import type { user_public } from './api_types';

const token_key = 'wikirun_access_token';
const user_key = 'wikirun_user';

type auth_listener = () => void;
const listeners = new Set<auth_listener>();

function safe_get(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safe_set(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: session-only auth */
  }
}

let memory_token: string | null = safe_get(token_key);
let memory_user: user_public | null = parse_user(safe_get(user_key));

function parse_user(raw: string | null): user_public | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<user_public>;
    return typeof parsed.user_id === 'string' && typeof parsed.nickname === 'string'
      ? { user_id: parsed.user_id, nickname: parsed.nickname }
      : null;
  } catch {
    return null;
  }
}

/** Reads the exp claim without verifying; the server is the authority. */
function token_is_expired(token: string): boolean {
  const payload_part = token.split('.')[1];
  if (!payload_part) return false;
  try {
    const json = atob(payload_part.replace(/-/g, '+').replace(/_/g, '/'));
    const payload = JSON.parse(json) as { exp?: number };
    return typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
}

export function get_token(): string | null {
  if (memory_token && token_is_expired(memory_token)) {
    clear_session();
    return null;
  }
  return memory_token;
}

export function get_user(): user_public | null {
  return get_token() ? memory_user : null;
}

export function is_logged_in(): boolean {
  return get_token() !== null;
}

export function save_session(token: string, user: user_public): void {
  memory_token = token;
  memory_user = user;
  safe_set(token_key, token);
  safe_set(user_key, JSON.stringify(user));
  notify();
}

export function clear_session(): void {
  const had_session = memory_token !== null;
  memory_token = null;
  memory_user = null;
  safe_set(token_key, null);
  safe_set(user_key, null);
  if (had_session) notify();
}

export function on_auth_change(listener: auth_listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  for (const listener of listeners) listener();
}
