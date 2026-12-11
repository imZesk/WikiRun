import { useSyncExternalStore } from 'react';
import type { user_public } from '../api/api_types';
import { get_user, on_auth_change } from '../api/auth_store';

let cached_user: user_public | null = get_user();
let cached_key = cached_user ? `${cached_user.user_id}` : '';

function snapshot(): user_public | null {
  const user = get_user();
  const key = user ? user.user_id : '';
  if (key !== cached_key) {
    cached_key = key;
    cached_user = user;
  }
  return cached_user;
}

function subscribe(listener: () => void): () => void {
  const off = on_auth_change(listener);
  // Another tab (or the game window) logging in or out.
  const on_storage = (event: StorageEvent): void => {
    if (event.key === null || event.key.startsWith('wikirun_')) listener();
  };
  window.addEventListener('storage', on_storage);
  return () => {
    off();
    window.removeEventListener('storage', on_storage);
  };
}

/** The logged-in user (or null), re-rendering on login and logout. */
export function use_auth(): user_public | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}
