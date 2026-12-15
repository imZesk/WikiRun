// The race page: the current Wikipedia article rendered in the content box,
// links followed through event delegation, the race portlet with the clock.
import { api_client, api_error, error_message } from '../api/api_client';
import type { article_page, attempt_state, title_ref } from '../api/api_types';
import { render_article } from './article_renderer';
import { announce, h, loading_block, replace_children } from './dom_helpers';
import {
  format_countdown,
  new_request_id,
  normalise_title,
  wikipedia_permanent_url,
  wikipedia_url,
} from '../shared/format_utils';
import { page_heading, portlet, set_page_chrome, shell_link, wiki_button } from './game_shell';
import { attach_link_delegation } from './link_delegation';
import { create_race_timer, type race_timer } from './race_timer';
import { clear_toasts, show_toast } from './toast';
import { rules_body } from './rules_content';

type pane = 'article' | 'target' | 'rules';

export type view_cleanup = () => void;

export interface race_hooks {
  /** The race is over (won, lost, expired or abandoned): the shell shows the result. */
  on_finished: (attempt_id: string, status: string) => void;
  /** Every state change (move, resync), for the shell's window chrome. */
  on_state?: (state: attempt_state) => void;
  on_error?: (message: string) => void;
  /** Arena duel: the shell drives the clock (server-synced) and ends the match. */
  duel?: boolean;
  on_duel_controls?: (controls: duel_controls) => void;
  /** Asks the player to confirm giving up; the shell answers with its own dialog. */
  confirm_give_up?: () => Promise<boolean>;
}

export interface duel_controls {
  /** Re-sync the race clock from the shell's server-corrected match clock. */
  sync_clock: (remaining_ms: number) => void;
  /** The match is decided: stop the clock and stop following links. */
  end_match: (result: 'win' | 'loss' | 'draw' | null) => void;
}

export async function race_view(container: HTMLElement, attempt_id: string, hooks: race_hooks): Promise<view_cleanup | void> {
  let state: attempt_state;
  replace_children(container, loading_block('Loading the race'));
  try {
    state = await api_client.get_attempt(attempt_id);
  } catch (cause) {
    set_page_chrome({ tabs: [{ id: 'article', label: 'article', selected: true }] });
    replace_children(container, ...page_heading('Race not available'), h('div', { class: 'wr_noarticle' }, h('p', {}, error_message(cause)), h('p', {}, shell_link('/', 'Back to the Main page'))));
    hooks.on_error?.(error_message(cause));
    return;
  }
  if (state.status !== 'active') {
    hooks.on_finished(attempt_id, state.status);
    return;
  }

  let disposed = false;
  let busy = false;
  let current_pane: pane = 'article';
  let article: article_page | null = null;

  // ----- content pieces -----
  const heading = h('h1', { class: 'wr_first_heading', id: 'wr_first_heading' }, state.current.display_title);
  const site_sub = h('div', { id: 'wr_site_sub' }, 'From WikiRun, the free race');
  const content_sub = h('div', { id: 'wr_content_sub' });
  const article_root = h('div', { class: 'wr_body_content mw-parser-output', id: 'wr_article', lang: 'en', dir: 'ltr' });
  const target_pane = h('div', { class: 'wr_body_content', id: 'wr_target_pane', hidden: true });
  const rules_pane = h('div', { id: 'wr_rules_pane', hidden: true }, rules_body());
  const loading_strip = h('div', { class: 'wr_loading_strip', role: 'status', hidden: true }, 'Loading…');
  const race_notice = h('div', { id: 'wr_race_notice', class: 'wr_race_notice' });

  // ----- race portlet -----
  const target_link = h('a', { href: '#', id: 'wr_race_target_link', title: 'Read about the target' }, state.challenge.target.display_title);
  target_link.addEventListener('click', (event) => {
    event.preventDefault();
    show_pane('target');
  });
  const hops_value = h('b', { id: 'wr_race_hops' }, String(state.hops));
  const time_value = h('b', { id: 'wr_race_time' }, format_countdown(state.remaining_ms));
  const duel = hooks.duel === true || state.mode === 'duel';
  // Duels: no hints, and forfeiting lives in the shell (it needs the match, not the attempt).
  const give_up_button = duel ? null : wiki_button('Give up', { id: 'wr_give_up' });
  const hint_button = state.mode === 'practice' && !duel ? wiki_button('Hint', { id: 'wr_hint' }) : null;
  const hint_box = h('div', { class: 'wr_hint_box', id: 'wr_hint_box', hidden: true });
  const race_portlet = portlet(
    'wr_p_race',
    duel ? 'ranked match' : state.mode === 'daily' ? 'daily race' : 'practice race',
    h(
      'ul',
      { class: 'wr_race_facts' },
      h('li', {}, 'Target: ', target_link),
      h('li', {}, 'Hops: ', hops_value),
      h('li', {}, 'Time left: ', time_value),
    ),
    duel
      ? h('p', { class: 'wr_small' }, 'First to the target wins. No hints in ranked matches.')
      : h('div', { class: 'wr_race_buttons' }, give_up_button, hint_button ? ' ' : null, hint_button),
    hint_box,
  );

  const tabs = (): Parameters<typeof set_page_chrome>[0]['tabs'] => [
    { id: 'article', label: 'article', href: '#', selected: current_pane === 'article', on_click: () => show_pane('article') },
    { id: 'target', label: 'target', href: '#', selected: current_pane === 'target', on_click: () => show_pane('target'), title: 'What you are looking for' },
    { id: 'rules', label: 'rules', href: '#', selected: current_pane === 'rules', on_click: () => show_pane('rules') },
    { id: 'result', label: 'result', disabled: true, title: 'Available when the race is over' },
  ];

  const render_chrome = (): void => {
    set_page_chrome({
      tabs: tabs(),
      extra_portlets: [race_portlet],
      toolbox: [
        { id: 'whatlinkshere', label: 'What links here?', on_click: () => show_pane('target'), title: 'Show the target article summary' },
        { id: 'print', label: 'Printable version', disabled: true, title: 'Not during a race' },
        article
          ? { id: 'permalink', label: 'Permanent link', href: wikipedia_permanent_url(article.title, article.revision_id), external: true, title: `Revision ${article.revision_id} on Wikipedia (opens a new window)` }
          : { id: 'permalink', label: 'Permanent link', disabled: true },
      ],
      footer: article
        ? {
            last_modified: duel
              ? `This page shows revision ${article.revision_id} of “${article.display_title}”, pinned for both players of this match.`
              : `This page shows revision ${article.revision_id} of “${article.display_title}”, pinned for every runner today (UTC).`,
            attribution_title: article.title,
          }
        : {},
    });
  };

  function show_pane(next: pane): void {
    current_pane = next;
    article_root.hidden = next !== 'article';
    target_pane.hidden = next !== 'target';
    rules_pane.hidden = next !== 'rules';
    if (next === 'target') {
      heading.textContent = state.challenge.target.display_title;
      site_sub.textContent = 'Your target, from WikiRun, the free race';
    } else if (next === 'rules') {
      heading.textContent = 'WikiRun:Rules';
      site_sub.textContent = 'From WikiRun, the free race';
    } else {
      heading.textContent = article?.display_title ?? state.current.display_title;
      site_sub.textContent = 'From WikiRun, the free race';
    }
    render_chrome();
    window.scrollTo({ top: 0 });
  }

  const render_target_pane = (): void => {
    const target = state.challenge.target;
    replace_children(
      target_pane,
      h('div', { class: 'hatnote' }, 'This is the article you have to reach. Your race clock keeps running. ', h('a', { href: '#', id: 'wr_back_to_article' }, 'Back to the article'), '.'),
      target.thumbnail_url
        ? h(
            'figure',
            { class: 'wr_target_thumb' },
            h('img', { src: target.thumbnail_url, alt: '', width: 180, referrerpolicy: 'no-referrer' }),
            h('figcaption', {}, target.display_title),
          )
        : null,
      target.description ? h('p', { class: 'wr_target_description' }, h('i', {}, target.description)) : null,
      h('p', {}, target.extract || 'No summary available.'),
      h('p', { class: 'wr_small' }, 'Summary text from ', h('a', { href: wikipedia_url(target.title), target: '_blank', rel: 'noopener noreferrer' }, 'Wikipedia'), ' (CC BY-SA 4.0).'),
    );
    target_pane.querySelector('#wr_back_to_article')?.addEventListener('click', (event) => {
      event.preventDefault();
      show_pane('article');
    });
  };

  const route_line = (route: title_ref[]): HTMLElement => {
    const parts: (HTMLElement | string)[] = ['(Route: '];
    route.forEach((step, index) => {
      if (index > 0) parts.push(' → ');
      parts.push(index === route.length - 1 ? h('b', {}, step.display_title) : step.display_title);
    });
    parts.push(')');
    return h('span', {}, ...parts);
  };

  const update_state_view = (): void => {
    hooks.on_state?.(state);
    hops_value.textContent = String(state.hops);
    replace_children(content_sub, route_line(state.route));
    replace_children(
      race_notice,
      h('span', {}, 'Racing to '),
      h('b', {}, state.challenge.target.display_title),
      h('span', {}, ` · ${state.hops} ${state.hops === 1 ? 'click' : 'clicks'} · `),
      h('span', { class: 'wr_notice_time' }, `${format_countdown(timer?.remaining() ?? state.remaining_ms)} left`),
    );
    mark_visited();
  };

  const mark_visited = (): void => {
    const seen = new Set(state.route.map((step) => normalise_title(step.title)));
    for (const link of Array.from(article_root.querySelectorAll<HTMLAnchorElement>('a.wr_link'))) {
      link.classList.toggle('wr_visited', seen.has(normalise_title(link.getAttribute('data-wr_target') ?? '')));
    }
  };

  let finished_sent = false;
  const go_to_result = (): void => {
    if (disposed || finished_sent) return;
    finished_sent = true;
    hooks.on_finished(attempt_id, state.status);
  };

  const set_busy = (value: boolean): void => {
    busy = value;
    loading_strip.hidden = !value;
    article_root.classList.toggle('wr_busy', value);
    document.body.classList.toggle('wr_wait', value);
  };

  const load_article = async (): Promise<void> => {
    set_busy(true);
    try {
      const page = await api_client.get_article(attempt_id);
      if (disposed) return;
      article = page;
      render_article(article_root, page.html);
      heading.textContent = page.display_title;
      document.title = `${page.display_title} - WikiRun, the free race`;
      mark_visited();
      if (current_pane !== 'article') show_pane('article');
      else render_chrome();
      window.scrollTo({ top: 0 });
    } catch (cause) {
      if (cause instanceof api_error && cause.status_code === 410) {
        go_to_result();
        return;
      }
      replace_children(
        article_root,
        h(
          'div',
          { class: 'wr_noarticle' },
          h('p', {}, h('b', {}, 'The article could not be loaded.')),
          h('p', {}, cause instanceof api_error && cause.status_code === 503 ? 'Wikipedia cannot be reached right now and this article is not cached yet.' : error_message(cause)),
          h('p', {}, h('a', { href: '#', id: 'wr_retry_article' }, 'Try again')),
        ),
      );
      article_root.querySelector('#wr_retry_article')?.addEventListener('click', (event) => {
        event.preventDefault();
        void load_article();
      });
    } finally {
      if (!disposed) set_busy(false);
    }
  };

  const apply_state = (next: attempt_state): boolean => {
    state = next;
    timer?.sync(next.remaining_ms);
    update_state_view();
    if (next.status !== 'active') {
      timer?.stop();
      go_to_result();
      return false;
    }
    return true;
  };

  const refresh_state = async (): Promise<void> => {
    try {
      const next = await api_client.get_attempt(attempt_id);
      if (!disposed) apply_state(next);
    } catch {
      /* keep the local clock; the next action will resync */
    }
  };

  let match_over = false;
  const follow_link = async (target_title: string, link_text: string): Promise<void> => {
    if (busy || disposed || match_over) return;
    set_busy(true);
    clear_toasts();
    const payload = { to_title: target_title, request_id: new_request_id(), expected_version: state.version };
    let next: attempt_state | null = null;
    for (let try_index = 0; try_index < 2 && next === null; try_index += 1) {
      try {
        next = await api_client.submit_move(attempt_id, payload);
      } catch (cause) {
        if (cause instanceof api_error && cause.status_code === 0 && try_index === 0) continue; // network: retry with same request_id
        set_busy(false);
        if (cause instanceof api_error) {
          if (cause.status_code === 410) return go_to_result();
          if (cause.status_code === 409) {
            show_toast('The race was updated in another tab. Reloading the current article.', 'info');
            await refresh_state();
            await load_article();
            return;
          }
          if (cause.status_code === 422) {
            show_toast(`“${link_text}” is not an article link in this revision, so it does not count.`, 'error');
            return;
          }
          if (cause.status_code === 503) {
            show_toast('Wikipedia cannot be reached right now. Your race is safe; try the link again in a moment.', 'error');
            return;
          }
        }
        show_toast(error_message(cause), 'error');
        return;
      }
    }
    if (!next || disposed) return;
    set_busy(false);
    announce(`Moved to ${next.current.display_title}. ${next.hops} clicks.`);
    if (apply_state(next)) await load_article();
  };

  // ----- clock -----
  let timer: race_timer | null = null;
  timer = create_race_timer({
    remaining_ms: state.remaining_ms,
    on_tick: (remaining_ms) => {
      time_value.textContent = format_countdown(remaining_ms);
      time_value.classList.toggle('wr_time_low', remaining_ms <= 30000);
      const notice_time = race_notice.querySelector('.wr_notice_time');
      if (notice_time) notice_time.textContent = `${format_countdown(remaining_ms)} left`;
    },
    on_expire: () => {
      void refresh_state().then(() => {
        if (!disposed && state.status === 'active') {
          // Server still thinks there is time (clock skew): ask again shortly.
          window.setTimeout(() => void refresh_state(), 1500);
        }
      });
    },
  });

  give_up_button?.addEventListener('click', async () => {
    give_up_button!.disabled = true;
    const confirmed = hooks.confirm_give_up ? await hooks.confirm_give_up() : window.confirm('Give up this race? It will score 0 points.');
    if (disposed) return;
    if (!confirmed) {
      give_up_button!.disabled = false;
      return;
    }
    void api_client
      .abandon_attempt(attempt_id)
      .then((next) => apply_state(next))
      .catch((cause) => {
        give_up_button!.disabled = false;
        show_toast(error_message(cause), 'error');
      });
  });

  hint_button?.addEventListener('click', () => {
    hint_button.disabled = true;
    hint_box.hidden = false;
    replace_children(hint_box, h('i', {}, 'Thinking…'));
    void api_client
      .request_hint(attempt_id)
      .then((hint) => replace_children(hint_box, h('b', {}, 'Hint: '), hint.hint_text, h('span', { class: 'wr_hint_source' }, hint.source === 'llm' ? ' (AI)' : '')))
      .catch((cause) => replace_children(hint_box, error_message(cause)))
      .finally(() => {
        window.setTimeout(() => {
          if (!disposed) hint_button.disabled = false;
        }, 10000);
      });
  });

  const detach_links = attach_link_delegation(article_root, {
    on_follow: (target_title, link_text) => void follow_link(target_title, link_text),
    on_inert: () => undefined,
    is_busy: () => busy || match_over,
  });

  if (duel) {
    hooks.on_duel_controls?.({
      sync_clock: (remaining_ms) => {
        if (!disposed && !match_over) timer?.sync(remaining_ms);
      },
      end_match: (result) => {
        if (disposed || match_over) return;
        match_over = true;
        timer?.stop();
        clear_toasts();
        article_root.classList.add('wr_busy');
        const verdict = result === 'win' ? 'You won the match.' : result === 'loss' ? 'Your opponent won the match.' : result === 'draw' ? 'The match is a draw.' : 'The match is over.';
        replace_children(race_notice, h('b', {}, verdict), h('span', {}, ' Links no longer count.'));
        announce(verdict);
      },
    });
  }

  const on_visibility = (): void => {
    if (document.visibilityState === 'visible') void refresh_state();
  };
  document.addEventListener('visibilitychange', on_visibility);
  window.addEventListener('online', on_visibility);

  // ----- first paint -----
  render_target_pane();
  update_state_view();
  replace_children(container, race_notice, heading, site_sub, content_sub, loading_strip, article_root, target_pane, rules_pane);
  render_chrome();
  await load_article();

  return () => {
    disposed = true;
    timer?.stop();
    detach_links();
    document.removeEventListener('visibilitychange', on_visibility);
    window.removeEventListener('online', on_visibility);
    document.body.classList.remove('wr_wait');
    document.title = 'WikiRun, the free race';
  };
}
