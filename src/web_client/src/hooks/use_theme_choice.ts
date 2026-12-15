// The theme picked for today's race: ?theme= in the URL wins, then the last choice
// (localStorage), then General. Choosing a theme writes both.
import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { read_saved_theme, resolve_theme, save_theme, type theme_id } from '../shared/themes';

export function use_theme_choice(): [theme_id, (theme: theme_id) => void] {
  const [search, set_search] = useSearchParams();
  const theme = resolve_theme(search.get('theme'), read_saved_theme());
  const choose = useCallback(
    (next: theme_id) => {
      save_theme(next);
      set_search(
        (previous) => {
          const params = new URLSearchParams(previous);
          params.set('theme', next);
          return params;
        },
        { replace: true, preventScrollReset: true },
      );
    },
    [set_search],
  );
  return [theme, choose];
}
