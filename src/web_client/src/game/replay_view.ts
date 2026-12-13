// Replay mode of the retro window (game.html?replay=<attempt_id>): the race is played back
// article by article in the same MonoBook look, read-only. Before each jump the link the
// player clicked is marked and scrolled into view; the next article appears at the recorded
// offset (scaled by the speed). The embedding shell drives it through the bridge
// (replay_control) and gets its position back (replay_state).
import { api_client, api_error, error_message } from '../api/api_client';
import type { article_page, replay, title_ref } from '../api/api_types';
import { format_clock, normalise_title, plain_title, status_label, wikipedia_permanent_url } from '../shared/format_utils';
import type { replay_action, replay_phase, replay_speed, replay_state_event } from '../shared/game_bridge';
import { render_article } from './article_renderer';
import { h, loading_block, replace_children } from './dom_helpers';
import { page_heading, portlet, set_page_chrome, shell_link } from './game_shell';

export type replay_state = Omit<replay_state_event, 'kind'>;

export interface replay_hooks {
  on_state: (state: replay_state) => void;
  on_navigate: (path: string) => void;
}

export interface replay_controller {
  command: (action: replay_action) => void;
  dispose: () => void;
}

/** Real-time warning before a jump: the clicked link is marked and scrolled to this long before the next article. */
export const jump_lead_ms = 1200;

/** Real-time minimum the marked link stays on screen before the jump, so a long scroll never hides the click. */
export const jump_dwell_ms = 1400;

/** Dwell scaled down gently with speed (1x 1400 ms, 2x ~990 ms, 4x 700 ms). */
export function dwell_for(speed: number): number {
  return Math.round(jump_dwell_ms / Math.sqrt(Math.max(1, speed)));
}
const tick_ms = 50;
const state_every_ms = 200;

/** Race-clock offset at which article `index` of the route appears (0 = start article). */
export function step_offsets(data: Pick<replay, 'steps'>): number[] {
  return [0, ...data.steps.map((step) => Math.max(0, step.offset_ms))];
}

export function replay_duration(data: Pick<replay, 'steps' | 'elapsed_ms'>): number {
  const offsets = step_offsets(data);
  return Math.max(data.elapsed_ms, offsets[offsets.length - 1] ?? 0, 1);
}

/** Index of the article on screen at `position_ms` (the last step whose offset has passed). */
export function step_index_at(offsets: number[], position_ms: number): number {
  let index = 0;
  for (let candidate = 1; candidate < offsets.length; candidate += 1) {
    if ((offsets[candidate] ?? Infinity) <= position_ms) index = candidate;
  }
  return index;
}

/** Race-clock span before step `index + 1` during which its link is marked as "about to be clicked". */
export function lead_window(offsets: number[], index: number, speed: number): number {
  const gap = (offsets[index + 1] ?? 0) - (offsets[index] ?? 0);
  return Math.min(jump_lead_ms * speed, Math.max(0, gap) * 0.6);
}

/** Links of the rendered article that lead to `target` (by data-wr_target, else by visible text). */
export function find_clicked_links(root: ParentNode, target: title_ref): HTMLAnchorElement[] {
  const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('a.wr_link'));
  const wanted = normalise_title(target.title);
  const by_target = links.filter((link) => normalise_title(link.getAttribute('data-wr_target') ?? '') === wanted);
  if (by_target.length) return by_target;
  const text = normalise_title(plain_title(target.display_title || target.title));
  return links.filter((link) => normalise_title(link.textContent ?? '') === text);
}

function route_of(data: replay): title_ref[] {
  return [data.challenge.start, ...data.steps.map((step) => ({ title: step.to_title, display_title: step.display_title }))];
}

function ending_line(data: replay): string {
  const clicks = `${data.hops} ${data.hops === 1 ? 'click' : 'clicks'}`;
  const target = plain_title(data.challenge.target.display_title);
  switch (data.status) {
    case 'won':
      return `@${data.player.nickname} reached ${target} in ${clicks} (${format_clock(data.elapsed_ms)}), ${data.score} points.`;
    case 'abandoned':
      return `@${data.player.nickname} gave up here after ${clicks}.`;
    default:
      return `The clock ran out after ${clicks}; ${target} was not reached.`;
  }
}

export function replay_view(container: HTMLElement, attempt_id: string, hooks: replay_hooks): replay_controller {
  let disposed = false;
  let data: replay | null = null;
  let route: title_ref[] = [];
  let offsets: number[] = [0];
  let duration_ms = 1;
  let phase: replay_phase = 'loading';
  let playing = false;
  let speed: replay_speed = 1;
  let position_ms = 0;
  let shown_index = -1;
  let shown_article: article_page | null = null;
  let step_loading = false;
  let armed_index = -1;
  let hold_until = 0;
  let load_token = 0;
  let last_tick = performance.now();
  let last_state_at = 0;
  let error_info: { status_code: number; message: string } | null = null;
  const articles = new Map<string, Promise<article_page>>();

  // ----- page pieces -----
  const notice = h('div', { id: 'wr_race_notice', class: 'wr_race_notice wr_replay_notice', role: 'status' });
  const heading = h('h1', { class: 'wr_first_heading', id: 'wr_first_heading' }, 'Replay');
  const site_sub = h('div', { id: 'wr_site_sub' }, 'From WikiRun, the free race');
  const content_sub = h('div', { id: 'wr_content_sub' });
  const finale = h('div', { class: 'wr_replay_finale', id: 'wr_replay_finale', hidden: true });
  const missing_link = h('div', { class: 'hatnote wr_replay_missing', hidden: true });
  const article_root = h('div', { class: 'wr_body_content mw-parser-output wr_replay_readonly', id: 'wr_article', lang: 'en', dir: 'ltr' });
  const loading_strip = h('div', { class: 'wr_loading_strip', role: 'status', hidden: true }, 'Loading…');
  const facts = {
    step: h('b', { id: 'wr_replay_step' }, '0/0'),
    clock: h('b', { id: 'wr_replay_clock' }, '0:00'),
    result: h('span', { id: 'wr_replay_result' }, ''),
  };

  // read-only: no link of the article can be followed during a replay
  const block_links = (event: Event): void => {
    const origin = event.target instanceof Element ? event.target : null;
    if (origin?.closest('a.wr_link, span.wr_inert')) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  article_root.addEventListener('click', block_links, true);

  const emit = (force = false): void => {
    const now = performance.now();
    if (!force && now - last_state_at < state_every_ms) return;
    last_state_at = now;
    hooks.on_state({
      attempt_id,
      phase,
      playing,
      position_ms: Math.round(position_ms),
      duration_ms: Math.round(duration_ms),
      step_index: Math.max(0, shown_index),
      step_count: data?.steps.length ?? 0,
      speed,
      ...(error_info ? { status_code: error_info.status_code, message: error_info.message } : {}),
    });
  };

  const fetch_article = (title: string): Promise<article_page> => {
    const key = normalise_title(title);
    let pending = articles.get(key);
    if (!pending) {
      pending = api_client.get_replay_article(attempt_id, title);
      pending.catch(() => articles.delete(key));
      articles.set(key, pending);
    }
    return pending;
  };

  const render_chrome = (): void => {
    if (!data) return;
    const nickname = data.player.nickname;
    set_page_chrome({
      tabs: [
        { id: 'replay', label: 'replay', href: '#', selected: true, title: 'Watching a finished race' },
        { id: 'player', label: `@${nickname}`, href: `/u/${encodeURIComponent(nickname)}`, title: 'Player profile', on_click: () => hooks.on_navigate(`/u/${encodeURIComponent(nickname)}`) },
        { id: 'edit', label: 'edit', disabled: true, title: 'Replays are read-only' },
      ],
      extra_portlets: [
        portlet(
          'wr_p_race',
          data.mode === 'daily' ? 'daily replay' : 'practice replay',
          h(
            'ul',
            { class: 'wr_race_facts' },
            h('li', {}, 'Runner: ', shell_link(`/u/${encodeURIComponent(nickname)}`, `@${nickname}`, 'Player profile')),
            h('li', {}, 'Target: ', h('b', {}, plain_title(data.challenge.target.display_title))),
            h('li', {}, 'Step: ', facts.step),
            h('li', {}, 'Clock: ', facts.clock),
            h('li', {}, 'Result: ', facts.result),
          ),
        ),
      ],
      toolbox: [
        { id: 'whatlinkshere', label: 'What links here?', disabled: true, title: 'Not in a replay' },
        { id: 'print', label: 'Printable version', disabled: true, title: 'Replays cannot be printed' },
        shown_article
          ? { id: 'permalink', label: 'Permanent link', href: wikipedia_permanent_url(shown_article.title, shown_article.revision_id), external: true, title: `Revision ${shown_article.revision_id} on Wikipedia (opens a new window)` }
          : { id: 'permalink', label: 'Permanent link', disabled: true },
      ],
      footer: shown_article
        ? { last_modified: `This page shows revision ${shown_article.revision_id} of “${plain_title(shown_article.display_title)}”, as pinned on the day of the race (${data.utc_date}, UTC).`, attribution_title: shown_article.title }
        : {},
    });
  };

  const render_route_line = (): void => {
    const parts: (HTMLElement | string)[] = ['(Route: '];
    route.forEach((step, index) => {
      if (index > 0) parts.push(' → ');
      const label = plain_title(step.display_title || step.title);
      if (index === shown_index) parts.push(h('b', { class: 'wr_replay_here' }, label));
      else if (index > shown_index) parts.push(h('span', { class: 'wr_replay_future' }, label));
      else parts.push(label);
    });
    parts.push(')');
    replace_children(content_sub, h('span', {}, ...parts));
  };

  const render_status = (): void => {
    if (!data) return;
    const count = data.steps.length;
    const index = Math.max(0, shown_index);
    facts.step.textContent = `${index}/${count}`;
    facts.clock.textContent = `${format_clock(position_ms)} / ${format_clock(duration_ms)}`;
    const state_word = phase === 'ended' ? 'finished' : playing ? (step_loading ? 'loading' : 'playing') : 'paused';
    replace_children(
      notice,
      h('span', {}, `Replay of `),
      h('b', {}, `@${data.player.nickname}`),
      h('span', {}, ' racing to '),
      h('b', {}, plain_title(data.challenge.target.display_title)),
      h('span', { class: 'wr_replay_notice_meta' }, ` · step ${index}/${count} · ${format_clock(position_ms)} · ${state_word}${speed > 1 ? ` · ${speed}×` : ''}`),
    );
    const show_finale = phase === 'ended' || (index === count && data.status === 'won');
    finale.hidden = !show_finale;
    if (show_finale) replace_children(finale, h('b', {}, data.status === 'won' ? 'Target reached. ' : `${status_label(data.status)}. `), ending_line(data));
  };

  const mark_next = (): void => {
    if (!data) return;
    for (const link of Array.from(article_root.querySelectorAll('.wr_replay_next, .wr_replay_clicking'))) {
      link.classList.remove('wr_replay_next', 'wr_replay_clicking', 'wr_replay_primary');
    }
    missing_link.hidden = true;
    const next = route[shown_index + 1];
    if (!next) return;
    const links = find_clicked_links(article_root, next);
    for (const link of links) link.classList.add('wr_replay_next');
    const primary = links.find((link) => !link.closest('.wr_toc')) ?? links[0];
    primary?.classList.add('wr_replay_primary');
    if (!links.length) {
      missing_link.hidden = false;
      replace_children(missing_link, 'Next click: ', h('b', {}, plain_title(next.display_title || next.title)), ' (the link sits in a part of the page that is not shown here).');
    }
  };

  /** Highlights the clicked link strongly and scrolls it into view, just before the jump. */
  const arm_jump = (smooth: boolean): void => {
    armed_index = shown_index;
    const primary = article_root.querySelector<HTMLAnchorElement>('a.wr_replay_primary');
    if (!primary) return;
    // open a collapsed navbox / section that hides the link
    let collapsed = primary.closest<HTMLElement>('.wr_collapsed');
    while (collapsed) {
      collapsed.classList.remove('wr_collapsed');
      const toggle = collapsed.querySelector<HTMLAnchorElement>('.wr_collapse_toggle .wr_toggle');
      if (toggle) toggle.textContent = 'hide';
      collapsed = collapsed.parentElement?.closest<HTMLElement>('.wr_collapsed') ?? null;
    }
    primary.classList.add('wr_replay_clicking');
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    // scroll this window only: scrollIntoView would also scroll the embedding page around the iframe
    const box = primary.getBoundingClientRect();
    const goal = Math.max(0, window.scrollY + box.top - window.innerHeight / 2 + box.height / 2);
    // a long way down: skip most of it instantly, then glide the last screen so the eye still follows
    const distance = goal - window.scrollY;
    if (smooth && !reduced && Math.abs(distance) > window.innerHeight * 1.5) {
      window.scrollTo({ top: goal - Math.sign(distance) * window.innerHeight * 0.8, behavior: 'auto' });
    }
    window.scrollTo({ top: goal, behavior: smooth && !reduced ? 'smooth' : 'auto' });
    hold_until = performance.now() + dwell_for(speed);
  };

  const show_step = async (index: number): Promise<void> => {
    if (!data) return;
    const token = ++load_token;
    shown_index = index;
    armed_index = -1;
    step_loading = true;
    loading_strip.hidden = false;
    render_route_line();
    render_status();
    emit(true);
    const title = route[index]?.title ?? data.challenge.start.title;
    try {
      const page = await fetch_article(title);
      if (disposed || token !== load_token) return;
      shown_article = page;
      render_article(article_root, page.html);
      heading.textContent = plain_title(page.display_title);
      document.title = `${plain_title(page.display_title)} - Replay - WikiRun, the free race`;
      mark_next();
      window.scrollTo({ top: 0 });
      render_chrome();
      const following = route[index + 1];
      if (following) void fetch_article(following.title).catch(() => undefined);
    } catch (cause) {
      if (disposed || token !== load_token) return;
      shown_article = null;
      replace_children(
        article_root,
        h(
          'div',
          { class: 'wr_noarticle' },
          h('p', {}, h('b', {}, `“${plain_title(route[index]?.display_title ?? title)}” could not be loaded.`)),
          h('p', {}, cause instanceof api_error && cause.status_code === 503 ? 'Wikipedia cannot be reached right now and this article is not cached yet.' : error_message(cause)),
        ),
      );
      heading.textContent = plain_title(route[index]?.display_title ?? title);
    } finally {
      if (!disposed && token === load_token) {
        step_loading = false;
        loading_strip.hidden = true;
        last_tick = performance.now();
        sync(false);
      }
    }
  };

  /** Brings the page in line with position_ms: the right article, and the jump marker when it is due. */
  const sync = (smooth: boolean): void => {
    if (!data) return;
    const index = step_index_at(offsets, position_ms);
    if (index !== shown_index) {
      void show_step(index);
      return;
    }
    if (step_loading) return;
    const next_offset = offsets[index + 1];
    if (next_offset !== undefined && armed_index !== index && position_ms >= next_offset - lead_window(offsets, index, speed)) arm_jump(smooth);
    render_status();
  };

  const tick = (): void => {
    const now = performance.now();
    const delta = now - last_tick;
    last_tick = now;
    if (!data || phase === 'error' || phase === 'loading') return;
    if (playing && !step_loading) {
      position_ms = Math.min(duration_ms, position_ms + delta * speed);
      // hold the clock just before the jump until the marked link has been visible long enough
      const next_offset = offsets[shown_index + 1];
      if (next_offset !== undefined && position_ms >= next_offset) {
        if (armed_index !== shown_index) {
          position_ms = next_offset - 1;
          arm_jump(true);
        } else if (now < hold_until) {
          position_ms = next_offset - 1;
        }
      }
      sync(true);
      if (position_ms >= duration_ms) {
        playing = false;
        phase = 'ended';
        render_status();
        emit(true);
      }
    }
    emit();
  };
  const timer = window.setInterval(tick, tick_ms);

  const seek = (target_ms: number): void => {
    position_ms = Math.max(0, Math.min(duration_ms, target_ms));
    armed_index = -1;
    hold_until = 0;
    if (phase === 'ended' && position_ms < duration_ms) phase = 'ready';
    if (position_ms >= duration_ms) {
      phase = 'ended';
      playing = false;
    }
    last_tick = performance.now();
    // re-arm (or not) for the new position on the article already shown
    if (step_index_at(offsets, position_ms) === shown_index && !step_loading) mark_next();
    sync(false);
    emit(true);
  };

  const command = (action: replay_action): void => {
    if (!data || phase === 'error' || phase === 'loading') {
      if (action.action === 'speed') speed = action.speed;
      return;
    }
    switch (action.action) {
      case 'play':
        if (phase === 'ended') seek(0);
        playing = true;
        last_tick = performance.now();
        break;
      case 'pause':
        playing = false;
        break;
      case 'restart':
        seek(0);
        playing = true;
        break;
      case 'seek':
        seek(action.position_ms);
        break;
      case 'speed':
        speed = action.speed;
        break;
    }
    render_status();
    emit(true);
  };

  // ----- load -----
  set_page_chrome({ tabs: [{ id: 'replay', label: 'replay', selected: true }] });
  replace_children(container, loading_block('Loading the replay'));
  emit(true);
  void (async () => {
    try {
      data = await api_client.get_replay(attempt_id);
    } catch (cause) {
      if (disposed) return;
      const status_code = cause instanceof api_error ? cause.status_code : 0;
      error_info = { status_code, message: error_message(cause) };
      phase = 'error';
      replace_children(
        container,
        ...page_heading(status_code === 403 ? 'Replay locked until you finish today’s daily' : 'Replay not available'),
        h(
          'div',
          { class: 'wr_noarticle' },
          h('p', {}, error_message(cause)),
          h('p', {}, status_code === 403 ? shell_link('/play/daily', 'Play today’s daily') : shell_link('/', 'Back to the Main page')),
        ),
      );
      emit(true);
      return;
    }
    if (disposed) return;
    route = route_of(data);
    offsets = step_offsets(data);
    duration_ms = replay_duration(data);
    facts.result.textContent = data.status === 'won' ? `${status_label(data.status)}, ${data.score} pts` : status_label(data.status);
    replace_children(container, notice, heading, site_sub, content_sub, loading_strip, finale, missing_link, article_root);
    render_chrome();
    phase = 'ready';
    playing = true; // starts on its own; the shell can pause it
    await show_step(0);
    last_tick = performance.now();
    emit(true);
  })();

  return {
    command,
    dispose: () => {
      disposed = true;
      window.clearInterval(timer);
      article_root.removeEventListener('click', block_links, true);
      document.title = 'WikiRun, the free race';
    },
  };
}
