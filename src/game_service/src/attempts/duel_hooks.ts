import { Injectable, Logger } from '@nestjs/common';
import type { attempt_entity } from './attempt_entity.js';

/** What the arena module wants to hear about duel attempts (implemented by arena_service). */
export interface duel_listener {
  /** A move of a duel attempt was committed (attempt is the updated row; status 'won' = reached the target). */
  after_duel_move(attempt: attempt_entity): Promise<void>;
  /** The owner gave up a duel attempt (counts as a forfeit of the match). */
  after_duel_abandon(attempt: attempt_entity): Promise<void>;
}

/**
 * Indirection between attempts (move pipeline) and arena (match lifecycle): attempts_service calls these after its
 * transaction commits; arena_service registers itself on startup. Without a listener nothing happens.
 * Listener errors are logged and never fail the move itself (the match tick repairs state).
 */
@Injectable()
export class duel_hooks {
  private readonly logger = new Logger('duel_hooks');
  private listener: duel_listener | null = null;

  register(listener: duel_listener): void {
    this.listener = listener;
  }

  async after_move(attempt: attempt_entity): Promise<void> {
    if (attempt.mode !== 'duel' || !this.listener) return;
    try {
      await this.listener.after_duel_move(attempt);
    } catch (err) {
      this.logger.warn({ message: 'duel move hook failed', attempt_id: attempt.attempt_id, error: String((err as Error)?.message ?? err) });
    }
  }

  async after_abandon(attempt: attempt_entity): Promise<void> {
    if (attempt.mode !== 'duel' || !this.listener) return;
    try {
      await this.listener.after_duel_abandon(attempt);
    } catch (err) {
      this.logger.warn({ message: 'duel abandon hook failed', attempt_id: attempt.attempt_id, error: String((err as Error)?.message ?? err) });
    }
  }
}
