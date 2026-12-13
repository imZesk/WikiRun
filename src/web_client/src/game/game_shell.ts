// The MonoBook-style frame inside the retro game window: content tabs, personal tools,
// sidebar portlets and the footer. Links marked data-wr_shell_path open in the modern
// site (the embedding shell routes them; see game_main.ts).
import { get_user } from '../api/auth_store';
import { h, replace_children, type child_node } from './dom_helpers';

export interface tab_def {
  id: string;
  label: string;
  href?: string;
  selected?: boolean;
  disabled?: boolean;
  title?: string;
  on_click?: () => void;
}

export interface toolbox_item {
  id: string;
  label: string;
  href?: string;
  external?: boolean;
  disabled?: boolean;
  title?: string;
  on_click?: () => void;
}

export interface footer_info {
  /** e.g. "This page shows revision 123 of “Minecraft”, pinned for 1 December 2026 (UTC)." */
  last_modified?: string;
  /** Article title for the CC BY-SA attribution line (only on pages showing Wikipedia text). */
  attribution_title?: string;
}

export interface page_chrome {
  tabs: tab_def[];
  /** Extra portlets drawn between "navigation" and "toolbox" (the race portlet). */
  extra_portlets?: HTMLElement[];
  toolbox?: toolbox_item[];
  footer?: footer_info;
  active_nav?: string;
}

const nav_items: { id: string; label: string; href: string; title: string }[] = [
  { id: 'main', label: 'Main page', href: '/', title: 'Today’s race (leaves the race window; your clock keeps running)' },
  { id: 'leaderboard', label: 'Leaderboard', href: '/leaderboards', title: 'Today’s runners' },
  { id: 'missions', label: 'Missions', href: '/missions', title: 'Today’s missions' },
  { id: 'players', label: 'Players', href: '/players', title: 'Find other runners' },
];

/** A link that leaves the game window for a page of the modern site. */
export function shell_link(path: string, label: string, title?: string): HTMLAnchorElement {
  return h('a', { href: path, target: '_top', 'data-wr_shell_path': path, title: title ?? null }, label);
}

let current_chrome: page_chrome = { tabs: [] };

export function portlet(id: string, heading: string, ...body: child_node[]): HTMLElement {
  return h(
    'div',
    { class: 'wr_portlet', id, role: 'navigation', 'aria-labelledby': `${id}_label` },
    h('h3', { id: `${id}_label` }, heading),
    h('div', { class: 'wr_pbody' }, ...body),
  );
}

function render_tabs(): void {
  const host = document.getElementById('wr_p_cactions');
  if (!host) return;
  const items = current_chrome.tabs.map((tab) => {
    const classes = [tab.selected ? 'wr_selected' : '', tab.disabled ? 'wr_disabled' : ''].filter(Boolean).join(' ');
    let inner: HTMLElement;
    if (tab.disabled) {
      inner = h('span', { title: tab.title ?? null }, tab.label);
    } else {
      inner = h('a', { href: tab.href ?? '#', title: tab.title ?? null }, tab.label);
      if (tab.on_click) {
        const handler = tab.on_click;
        inner.addEventListener('click', (event) => {
          event.preventDefault();
          handler();
        });
      }
    }
    return h('li', { id: `wr_ca_${tab.id}`, class: classes || null }, inner);
  });
  replace_children(host, h('h3', { class: 'wr_hidden' }, 'Views'), h('div', { class: 'wr_pbody' }, h('ul', {}, ...items)));
}

function render_personal(): void {
  const host = document.getElementById('wr_p_personal');
  if (!host) return;
  const user = get_user();
  const items: HTMLElement[] = user
    ? [
        h('li', { id: 'wr_pt_userpage', class: 'wr_pt_user' }, shell_link(`/u/${encodeURIComponent(user.nickname)}`, user.nickname, 'Your profile')),
        h('li', { id: 'wr_pt_preferences' }, shell_link('/me/settings', 'my preferences')),
        h('li', { id: 'wr_pt_mymissions' }, shell_link('/missions', 'my missions')),
      ]
    : [h('li', { id: 'wr_pt_login', class: 'wr_pt_anon' }, shell_link('/login', 'log in'))];
  replace_children(host, h('h3', { class: 'wr_hidden' }, 'Personal tools'), h('div', { class: 'wr_pbody' }, h('ul', {}, ...items)));
}

function render_portlets(): void {
  const host = document.getElementById('wr_portlets');
  if (!host) return;
  const navigation = portlet(
    'wr_p_navigation',
    'navigation',
    h(
      'ul',
      {},
      ...nav_items.map((item) =>
        h(
          'li',
          { id: `wr_n_${item.id}`, class: current_chrome.active_nav === item.id ? 'wr_active' : null },
          shell_link(item.href, item.label, item.title),
        ),
      ),
    ),
  );
  const toolbox_items = current_chrome.toolbox ?? default_toolbox();
  const toolbox = portlet(
    'wr_p_tb',
    'toolbox',
    h(
      'ul',
      {},
      ...toolbox_items.map((item) => {
        if (item.disabled) return h('li', { id: `wr_t_${item.id}`, class: 'wr_disabled' }, h('span', { title: item.title ?? 'Not available here' }, item.label));
        const link = h(
          'a',
          {
            href: item.href ?? '#',
            title: item.title ?? null,
            target: item.external ? '_blank' : null,
            rel: item.external ? 'noopener noreferrer' : null,
          },
          item.label,
        );
        if (item.on_click) {
          const handler = item.on_click;
          link.addEventListener('click', (event) => {
            event.preventDefault();
            handler();
          });
        }
        return h('li', { id: `wr_t_${item.id}` }, link);
      }),
    ),
  );
  replace_children(host, navigation, ...(current_chrome.extra_portlets ?? []), toolbox);
}

function default_toolbox(): toolbox_item[] {
  return [
    { id: 'whatlinkshere', label: 'What links here?', disabled: true, title: 'Only during a race' },
    { id: 'print', label: 'Printable version', disabled: true, title: 'Races cannot be printed' },
    { id: 'permalink', label: 'Permanent link', disabled: true, title: 'Only on article pages' },
  ];
}

function render_footer(): void {
  const host = document.getElementById('wr_footer_info');
  if (!host) return;
  const footer = current_chrome.footer ?? {};
  const lines: HTMLElement[] = [];
  if (footer.last_modified) lines.push(h('li', { id: 'wr_f_lastmod' }, footer.last_modified));
  if (footer.attribution_title) {
    const history_url = `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(footer.attribution_title.replace(/ /g, '_'))}&action=history`;
    lines.push(
      h(
        'li',
        { id: 'wr_f_copyright' },
        'Article text from ',
        h('a', { href: `https://en.wikipedia.org/wiki/${encodeURIComponent(footer.attribution_title.replace(/ /g, '_'))}`, target: '_blank', rel: 'noopener noreferrer' }, 'Wikipedia'),
        ', the free encyclopedia, by ',
        h('a', { href: history_url, target: '_blank', rel: 'noopener noreferrer' }, 'its contributors'),
        ', available under ',
        h('a', { href: 'https://creativecommons.org/licenses/by-sa/4.0/', target: '_blank', rel: 'noopener noreferrer license' }, 'CC BY-SA 4.0'),
        '. Images belong to their respective authors; see each file on Wikimedia Commons.',
      ),
    );
  } else {
    lines.push(
      h(
        'li',
        { id: 'wr_f_copyright' },
        'Race articles come from ',
        h('a', { href: 'https://en.wikipedia.org/', target: '_blank', rel: 'noopener noreferrer' }, 'Wikipedia'),
        ', the free encyclopedia, under ',
        h('a', { href: 'https://creativecommons.org/licenses/by-sa/4.0/', target: '_blank', rel: 'noopener noreferrer license' }, 'CC BY-SA 4.0'),
        '. Topic list from Wikidata (CC0). WikiRun is a student project and is not affiliated with the Wikimedia Foundation.',
      ),
    );
  }
  lines.push(
    h(
      'li',
      { id: 'wr_f_links' },
      shell_link('/', 'About WikiRun'),
      ' - ',
      shell_link('/achievements', 'Achievements'),
      ' - ',
      h('a', { href: '/api/docs', target: '_blank', rel: 'noopener' }, 'API documentation'),
    ),
  );
  replace_children(host, ...lines);
}

/** Called by every view after it knows its tabs/portlets. */
export function set_page_chrome(chrome: page_chrome): void {
  current_chrome = chrome;
  render_tabs();
  render_portlets();
  render_footer();
}

export function update_footer(footer: footer_info): void {
  current_chrome = { ...current_chrome, footer };
  render_footer();
}

export function reset_page_chrome(active_nav?: string): void {
  set_page_chrome({ tabs: [], active_nav });
}

export function refresh_personal_tools(): void {
  render_personal();
}

/** Standard page heading block: h1 + "From WikiRun, the free race" + optional sub line. */
export function page_heading(title: child_node, sub?: child_node, site_sub = 'From WikiRun, the free race'): HTMLElement[] {
  const nodes: HTMLElement[] = [h('h1', { class: 'wr_first_heading', id: 'wr_first_heading' }, title), h('div', { id: 'wr_site_sub' }, site_sub)];
  if (sub) nodes.push(h('div', { id: 'wr_content_sub' }, sub));
  return nodes;
}

/** Old-school push button. */
export function wiki_button(label: string, attrs: Record<string, string | boolean | ((event: Event) => void) | null> = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: 'wr_button', ...attrs }, label);
}
