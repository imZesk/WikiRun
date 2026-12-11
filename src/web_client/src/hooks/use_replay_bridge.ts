import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { listen_to_game, post_to_game, type replay_action, type replay_state_event } from '../shared/game_bridge';

export interface replay_bridge {
  /** Latest state reported by the replay window, null until it speaks. */
  state: replay_state_event | null;
  send: (action: replay_action) => void;
}

/** Remote control of the replay window (game.html?replay=...): commands out, position back. */
export function use_replay_bridge(frame_ref: RefObject<HTMLIFrameElement | null>, attempt_id: string, on_navigate?: (path: string) => void): replay_bridge {
  const [state, set_state] = useState<replay_state_event | null>(null);
  const navigate_ref = useRef(on_navigate);
  navigate_ref.current = on_navigate;

  useEffect(() => {
    set_state(null);
    return listen_to_game(window, {
      get_source: () => frame_ref.current?.contentWindow,
      on_event: (event) => {
        if (event.kind === 'navigate') navigate_ref.current?.(event.path);
        else if (event.kind === 'replay_state' && event.attempt_id === attempt_id) set_state(event);
      },
    });
  }, [frame_ref, attempt_id]);

  const send = useCallback(
    (action: replay_action) => {
      post_to_game(frame_ref.current?.contentWindow, { kind: 'replay_control', ...action });
    },
    [frame_ref],
  );

  return { state, send };
}
