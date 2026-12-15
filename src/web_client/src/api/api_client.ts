// One transport for the whole client (React site and the retro game iframe).
// In mock mode (VITE_USE_MOCK=true) requests are answered in the browser.
import type {
  api_error_body,
  article_page,
  attempt_mode,
  attempt_result,
  attempt_state,
  auth_request,
  auth_response,
  health_response,
  hint_response,
  history_response,
  leaderboard_response,
  me_response,
  move_request,
  register_request,
  replay,
  themes_response,
  today_all_response,
  today_challenge,
} from './api_types';
import { clear_session, get_token } from './auth_store';

export const api_base = '/api';

export class api_error extends Error {
  readonly status_code: number;
  readonly error: string;

  constructor(status_code: number, error: string, message: string) {
    super(message);
    this.name = 'api_error';
    this.status_code = status_code;
    this.error = error;
  }
}

export interface transport_request {
  method: string;
  path: string;
  /** JSON-serialisable value, or FormData for multipart uploads. */
  body?: unknown;
  token: string | null;
}

export interface transport_response {
  status: number;
  body: unknown;
}

export type transport_fn = (request: transport_request) => Promise<transport_response>;

// Article pages can be large and may need a fresh fetch from Wikipedia on the server.
const request_timeout_ms = 20000;

async function fetch_transport(request: transport_request): Promise<transport_response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const is_form = typeof FormData !== 'undefined' && request.body instanceof FormData;
  if (request.body !== undefined && !is_form) headers['Content-Type'] = 'application/json';
  if (request.token) headers['Authorization'] = `Bearer ${request.token}`;
  const controller = new AbortController();
  const timeout_id = setTimeout(() => controller.abort(), is_form ? 60000 : request_timeout_ms);
  try {
    const response = await fetch(`${api_base}${request.path}`, {
      method: request.method,
      headers,
      body: request.body === undefined ? undefined : is_form ? (request.body as FormData) : JSON.stringify(request.body),
      signal: controller.signal,
    });
    const text = await response.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = { status_code: response.status, error: response.statusText, message: text.slice(0, 200) };
      }
    }
    return { status: response.status, body };
  } finally {
    clearTimeout(timeout_id);
  }
}

let active_transport: transport_fn = fetch_transport;
let transport_ready: Promise<void> = Promise.resolve();

export const use_mock = import.meta.env.VITE_USE_MOCK === 'true';

// Mock mode is resolved at build time; the mock module is tree-shaken from production builds.
if (use_mock) {
  transport_ready = import('../mock/mock_server').then((module) => {
    active_transport = module.mock_transport;
  });
}

export function set_transport(transport: transport_fn): void {
  active_transport = transport;
  transport_ready = Promise.resolve();
}

type unauthorized_handler = () => void;
let on_unauthorized: unauthorized_handler = () => undefined;

export function set_unauthorized_handler(handler: unauthorized_handler): void {
  on_unauthorized = handler;
}

function normalise_message(body: unknown, fallback: string): { error: string; message: string } {
  if (body && typeof body === 'object') {
    const typed = body as Partial<api_error_body> & { detail?: unknown };
    let message = Array.isArray(typed.message) ? typed.message.join('; ') : typed.message;
    if (!message && typeof typed.detail === 'string') message = typed.detail;
    return { error: typed.error ?? fallback, message: message || fallback };
  }
  return { error: fallback, message: fallback };
}

export interface request_options {
  auth?: 'required' | 'optional' | 'none';
}

export async function request<result_type>(
  method: string,
  path: string,
  body?: unknown,
  options: request_options = {},
): Promise<result_type> {
  await transport_ready;
  const auth_mode = options.auth ?? 'none';
  const token = auth_mode === 'none' ? null : get_token();
  if (auth_mode === 'required' && !token) {
    on_unauthorized();
    throw new api_error(401, 'unauthorized', 'Please log in to continue.');
  }
  let response: transport_response;
  try {
    response = await active_transport({ method, path, body, token });
  } catch (cause) {
    const aborted = cause instanceof DOMException && cause.name === 'AbortError';
    throw new api_error(0, 'network_error', aborted ? 'The server took too long to answer.' : 'Cannot reach the WikiRun server.');
  }
  if (response.status >= 200 && response.status < 300) {
    return response.body as result_type;
  }
  const { error, message } = normalise_message(response.body, `Request failed (${response.status})`);
  if (response.status === 401 && token) {
    clear_session();
    on_unauthorized();
  }
  throw new api_error(response.status, error, message);
}

export function query_string(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const segment = (value: string): string => encodeURIComponent(value);

export const api_client = {
  register: (payload: register_request) => request<auth_response>('POST', '/auth/register', payload),
  login: (payload: auth_request) => request<auth_response>('POST', '/auth/login', payload),
  get_me: () => request<me_response>('GET', '/auth/me', undefined, { auth: 'required' }),

  get_themes: () => request<themes_response>('GET', '/themes'),
  get_today_challenge: (theme?: string) =>
    request<today_challenge>('GET', `/challenges/today${query_string({ theme })}`, undefined, { auth: 'optional' }),
  /** All of today's themed dailies, with the viewer's status when logged in. */
  get_today_all: () => request<today_all_response>('GET', '/challenges/today/all', undefined, { auth: 'optional' }),

  /** Daily: one ranked attempt per theme per UTC day. Practice with a theme: a random verified pair of it. */
  create_attempt: (mode: attempt_mode, theme?: string) =>
    request<attempt_state>('POST', '/attempts', theme ? { mode, theme } : { mode }, { auth: 'required' }),
  get_attempt: (attempt_id: string) =>
    request<attempt_state>('GET', `/attempts/${segment(attempt_id)}`, undefined, { auth: 'required' }),
  get_article: (attempt_id: string) =>
    request<article_page>('GET', `/attempts/${segment(attempt_id)}/article`, undefined, { auth: 'required' }),
  submit_move: (attempt_id: string, payload: move_request) =>
    request<attempt_state>('POST', `/attempts/${segment(attempt_id)}/moves`, payload, { auth: 'required' }),
  abandon_attempt: (attempt_id: string) =>
    request<attempt_state>('POST', `/attempts/${segment(attempt_id)}/abandon`, {}, { auth: 'required' }),
  get_result: (attempt_id: string) =>
    request<attempt_result>('GET', `/attempts/${segment(attempt_id)}/result`, undefined, { auth: 'required' }),
  request_hint: (attempt_id: string) =>
    request<hint_response>('POST', `/attempts/${segment(attempt_id)}/hint`, {}, { auth: 'required' }),

  // Public replays (token optional: it only unlocks today's daily once the viewer finished their own).
  get_replay: (attempt_id: string) => request<replay>('GET', `/replays/${segment(attempt_id)}`, undefined, { auth: 'optional' }),
  get_replay_article: (attempt_id: string, title: string) =>
    request<article_page>('GET', `/replays/${segment(attempt_id)}/article${query_string({ title })}`, undefined, { auth: 'optional' }),

  get_leaderboard: (challenge_id?: string, limit = 20, theme?: string) =>
    request<leaderboard_response>('GET', `/leaderboard${query_string({ challenge_id, theme: challenge_id ? undefined : theme, limit })}`),
  get_my_attempts: () => request<history_response>('GET', '/users/me/attempts', undefined, { auth: 'required' }),
  get_health: () => request<health_response>('GET', '/health'),
};

export function error_message(cause: unknown): string {
  if (cause instanceof api_error) return cause.message;
  if (cause instanceof Error) return cause.message;
  return 'Something went wrong.';
}
