// Countdown that trusts the server: it is re-synced from remaining_ms on every
// attempt_state, and only interpolates locally between syncs.

export interface race_timer_options {
  remaining_ms: number;
  on_tick: (remaining_ms: number) => void;
  on_expire: () => void;
  /** Injectable clock for tests. */
  now?: () => number;
  tick_ms?: number;
}

export interface race_timer {
  sync: (remaining_ms: number) => void;
  remaining: () => number;
  stop: () => void;
  is_running: () => boolean;
}

export function create_race_timer(options: race_timer_options): race_timer {
  const now = options.now ?? (() => Date.now());
  const tick_ms = options.tick_ms ?? 250;
  let deadline = now() + Math.max(0, options.remaining_ms);
  let interval_id: ReturnType<typeof setInterval> | null = null;
  let expired = false;
  let last_whole_second = -1;

  const remaining = (): number => Math.max(0, deadline - now());

  const tick = (): void => {
    const left = remaining();
    const whole = Math.ceil(left / 1000);
    if (whole !== last_whole_second) {
      last_whole_second = whole;
      options.on_tick(left);
    }
    if (left <= 0 && !expired) {
      expired = true;
      stop();
      options.on_expire();
    }
  };

  const start = (): void => {
    if (interval_id === null) interval_id = setInterval(tick, tick_ms);
  };

  function stop(): void {
    if (interval_id !== null) {
      clearInterval(interval_id);
      interval_id = null;
    }
  }

  const sync = (remaining_ms: number): void => {
    deadline = now() + Math.max(0, remaining_ms);
    last_whole_second = -1;
    if (remaining_ms > 0) {
      expired = false;
      start();
    }
    tick();
  };

  start();
  tick();

  return { sync, remaining, stop, is_running: () => interval_id !== null };
}
