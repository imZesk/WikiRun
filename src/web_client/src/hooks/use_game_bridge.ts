import { useEffect, useRef, useState, type RefObject } from 'react';
import { listen_to_game, type game_event } from '../shared/game_bridge';

export interface game_window_state {
  ready: boolean;
  hops: number;
  remaining_ms: number | null;
  current_title: string | null;
  target_title: string | null;
  status: string | null;
  error: string | null;
}

export interface game_bridge_handlers {
  on_finished?: (attempt_id: string, status: string) => void;
  on_navigate?: (path: string) => void;
  /** The game asks to confirm giving up (answer with post_to_game give_up_answer). */
  on_give_up_request?: () => void;
}

const initial_state: game_window_state = { ready: false, hops: 0, remaining_ms: null, current_title: null, target_title: null, status: null, error: null };

/** Listens to the retro game iframe and keeps its latest state. */
export function use_game_bridge(frame_ref: RefObject<HTMLIFrameElement | null>, attempt_id: string, handlers: game_bridge_handlers): game_window_state {
  const [state, set_state] = useState<game_window_state>(initial_state);
  const handlers_ref = useRef(handlers);
  handlers_ref.current = handlers;

  useEffect(() => {
    set_state(initial_state);
    return listen_to_game(window, {
      get_source: () => frame_ref.current?.contentWindow,
      on_event: (event: game_event) => {
        if (event.kind === 'navigate') {
          handlers_ref.current.on_navigate?.(event.path);
          return;
        }
        if (event.attempt_id !== attempt_id) return;
        if (event.kind === 'ready') set_state((previous) => ({ ...previous, ready: true }));
        else if (event.kind === 'state') {
          set_state((previous) => ({
            ...previous,
            ready: true,
            hops: event.hops,
            remaining_ms: event.remaining_ms,
            current_title: event.current_title,
            target_title: event.target_title,
            status: event.status,
          }));
        } else if (event.kind === 'give_up_request') handlers_ref.current.on_give_up_request?.();
        else if (event.kind === 'error') set_state((previous) => ({ ...previous, error: event.message }));
        else if (event.kind === 'finished') {
          set_state((previous) => ({ ...previous, status: event.status }));
          handlers_ref.current.on_finished?.(event.attempt_id, event.status);
        }
      },
    });
  }, [frame_ref, attempt_id]);

  return state;
}

/** A local countdown between bridge updates (display only; the game window is the authority). */
export function use_countdown(remaining_ms: number | null): number | null {
  const [now, set_now] = useState(() => Date.now());
  const anchor = useRef<{ at: number; remaining: number } | null>(null);
  useEffect(() => {
    anchor.current = remaining_ms === null ? null : { at: Date.now(), remaining: remaining_ms };
    set_now(Date.now());
  }, [remaining_ms]);
  useEffect(() => {
    const id = window.setInterval(() => set_now(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);
  if (!anchor.current) return null;
  return Math.max(0, anchor.current.remaining - (now - anchor.current.at));
}
