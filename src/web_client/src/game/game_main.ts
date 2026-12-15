// Entry of the retro game window (game.html), embedded by the modern shell in a
// same-origin iframe. It shares the JWT through localStorage (auth_store) and reports
// state and the finish to the shell through postMessage (shared/game_bridge.ts).
// game.html?replay=<attempt_id> plays a finished race back instead (replay_view.ts).
import './styles/monobook.css';
import './styles/article_content.css';
import { set_unauthorized_handler } from '../api/api_client';
import { get_token } from '../api/auth_store';
import { parse_shell_message, post_to_shell } from '../shared/game_bridge';
import { h, replace_children } from './dom_helpers';
import { page_heading, refresh_personal_tools, reset_page_chrome, shell_link } from './game_shell';
import { race_view, type duel_controls, type view_cleanup } from './race_view';
import { replay_view, type replay_controller } from './replay_view';

const embedded = window.parent !== window;
const container = document.getElementById('app_main') as HTMLElement;
const search = new URLSearchParams(window.location.search);
const attempt_id = search.get('attempt_id') ?? '';
const replay_id = search.get('replay') ?? '';
/** game.html?attempt_id=…&duel=<match_id>: an arena match (no hints, clock driven by the shell). */
const duel_match_id = search.get('duel') ?? '';

/** Leave the game window: through the shell's router when embedded, a full load otherwise. */
function open_in_site(path: string): void {
  if (!post_to_shell({ kind: 'navigate', path })) window.location.assign(path);
}

document.addEventListener('click', (event) => {
  const origin = event.target instanceof Element ? event.target : null;
  const link = origin?.closest<HTMLAnchorElement>('a[data-wr_shell_path]');
  if (!link) return;
  const path = link.getAttribute('data-wr_shell_path') ?? '/';
  if (!embedded) return; // target=_top does the full navigation
  event.preventDefault();
  open_in_site(path);
});

set_unauthorized_handler(() => open_in_site(`/login?next=${encodeURIComponent(attempt_id ? `/play/daily?attempt_id=${encodeURIComponent(attempt_id)}` : '/')}`));

let cleanup: view_cleanup | void;
let replay: replay_controller | null = null;
let duel: duel_controls | null = null;

/** Replays are public: no token needed (a token only unlocks today's daily once the viewer finished it). */
function start_replay(): void {
  replay?.dispose();
  replay = replay_view(container, replay_id, {
    on_state: (state) => post_to_shell({ kind: 'replay_state', ...state }),
    on_navigate: open_in_site,
  });
}

async function start(): Promise<void> {
  reset_page_chrome();
  refresh_personal_tools();
  if (replay_id) {
    start_replay();
    return;
  }
  if (!attempt_id) {
    replace_children(container, ...page_heading('No race selected'), h('div', { class: 'wr_noarticle' }, h('p', {}, 'Open a race from the ', shell_link('/', 'Main page'), '.')));
    return;
  }
  if (!get_token()) {
    open_in_site(`/login?next=${encodeURIComponent('/')}`);
    return;
  }
  post_to_shell({ kind: 'ready', attempt_id });
  cleanup = await race_view(container, attempt_id, {
    on_finished: (id, status) => {
      if (post_to_shell({ kind: 'finished', attempt_id: id, status })) return;
      window.location.assign(duel_match_id ? `/arena/match/${encodeURIComponent(duel_match_id)}` : `/result/${encodeURIComponent(id)}`);
    },
    duel: Boolean(duel_match_id),
    on_duel_controls: (controls) => {
      duel = controls;
    },
    on_state: (state) => {
      post_to_shell({
        kind: 'state',
        attempt_id: state.attempt_id,
        hops: state.hops,
        remaining_ms: state.remaining_ms,
        current_title: state.current.display_title,
        target_title: state.challenge.target.display_title,
        mode: state.mode,
        status: state.status,
      });
    },
    on_error: (message) => post_to_shell({ kind: 'error', attempt_id, message }),
    confirm_give_up: () =>
      new Promise<boolean>((resolve) => {
        // embedded: the site shows its own dialog; standalone game.html keeps the browser prompt
        if (!post_to_shell({ kind: 'give_up_request', attempt_id })) {
          resolve(window.confirm('Give up this race? It will score 0 points.'));
          return;
        }
        give_up_answer = resolve;
      }),
  });
}

/** Pending answer to a give_up_request sent to the shell. */
let give_up_answer: ((confirmed: boolean) => void) | null = null;

window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin || event.source !== window.parent) return;
  const command = parse_shell_message(event.data);
  if (command?.kind === 'replay_control') {
    const { kind: _kind, ...action } = command;
    replay?.command(action);
  } else if (command?.kind === 'refresh') {
    if (typeof cleanup === 'function') cleanup();
    duel = null;
    void start();
  } else if (command?.kind === 'duel_clock') {
    duel?.sync_clock(command.remaining_ms);
  } else if (command?.kind === 'arena_finished') {
    duel?.end_match(command.result);
  } else if (command?.kind === 'give_up_answer') {
    give_up_answer?.(command.confirmed);
    give_up_answer = null;
  } else if (command?.kind === 'focus_article') {
    document.getElementById('wr_content')?.focus();
  }
});

void start();
