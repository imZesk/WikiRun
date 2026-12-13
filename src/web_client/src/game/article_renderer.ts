// Turns the article html sent by the server (already sanitised by knowledge_service)
// into DOM, with a second defensive pass here, then adds the wiki furniture that the
// old skin drew around an article: a numbered "Contents" box and [show]/[hide] toggles.

const blocked_tags = new Set([
  'script', 'style', 'link', 'meta', 'base', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet',
  'form', 'input', 'button', 'textarea', 'select', 'option', 'noscript', 'template', 'audio', 'video', 'source', 'track',
  'svg', 'math', 'portal', 'dialog',
]);
const url_attributes = new Set(['href', 'src', 'srcset', 'xlink:href', 'action', 'formaction', 'poster', 'background']);
const allowed_image_hosts = /^https:\/\/(upload|thumb)\.wikimedia\.org\//;

function is_dangerous_url(value: string): boolean {
  const compact = value.replace(/[\u0000- ]/g, '').toLowerCase();
  return compact.startsWith('javascript:') || compact.startsWith('vbscript:') || compact.startsWith('data:text');
}

function make_inert(document_ref: Document, anchor: Element, reason: string): void {
  const span = document_ref.createElement('span');
  span.className = 'wr_inert';
  span.title = anchor.getAttribute('title') && !anchor.classList.contains('external') ? anchor.getAttribute('title') ?? reason : reason;
  while (anchor.firstChild) span.appendChild(anchor.firstChild);
  anchor.replaceWith(span);
}

/** Client-side defence in depth: strips anything executable and neutralises every non-race link. */
export function sanitise_article_html(html: string, document_ref: Document = document): DocumentFragment {
  const template = document_ref.createElement('template');
  template.innerHTML = html;
  const fragment = template.content;
  for (const element of Array.from(fragment.querySelectorAll('*'))) {
    if (!element.isConnected && !fragment.contains(element)) continue;
    const tag = element.tagName.toLowerCase();
    if (blocked_tags.has(tag)) {
      element.remove();
      continue;
    }
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction' || name === 'id' && /^wr_(content|global|column)/.test(attribute.value)) {
        element.removeAttribute(attribute.name);
      } else if (url_attributes.has(name) && is_dangerous_url(attribute.value)) {
        element.removeAttribute(attribute.name);
      } else if (name === 'style' && /expression\(|url\(|javascript:/i.test(attribute.value)) {
        element.removeAttribute(attribute.name);
      }
    }
    if (tag === 'img') {
      const src = element.getAttribute('src') ?? '';
      if (!allowed_image_hosts.test(src)) element.removeAttribute('src');
      const srcset = element.getAttribute('srcset');
      if (srcset && srcset.split(',').some((part) => !allowed_image_hosts.test(part.trim()))) element.removeAttribute('srcset');
      element.setAttribute('loading', 'lazy');
      element.setAttribute('decoding', 'async');
      element.setAttribute('referrerpolicy', 'no-referrer');
    }
  }
  for (const anchor of Array.from(fragment.querySelectorAll('a'))) {
    const target = anchor.getAttribute('data-wr_target');
    if (anchor.classList.contains('wr_link') && target && target.trim()) {
      anchor.setAttribute('href', `#/wiki/${target.trim().replace(/ /g, '_')}`);
      anchor.removeAttribute('target');
      continue;
    }
    make_inert(document_ref, anchor, anchor.classList.contains('external') ? 'External link (does not count in the race)' : 'This link does not count in the race');
  }
  return fragment;
}

interface toc_entry {
  level: number;
  number: string;
  text: string;
  heading: HTMLElement;
}

function heading_level(element: Element): number {
  return Number(element.tagName.slice(1));
}

/** Builds the numbered "Contents" box (MonoBook style) and inserts it before the first section heading. */
export function build_toc(root: HTMLElement): HTMLElement | null {
  const headings = Array.from(root.querySelectorAll<HTMLElement>('h2, h3, h4')).filter(
    (heading) => !heading.closest('.navbox, .infobox, table, .wr_toc'),
  );
  if (headings.length < 3) return null;
  const counters = [0, 0, 0];
  const entries: toc_entry[] = [];
  headings.forEach((heading, index) => {
    const level = Math.min(Math.max(heading_level(heading), 2), 4) - 2;
    counters[level] = (counters[level] ?? 0) + 1;
    for (let deeper = level + 1; deeper < counters.length; deeper += 1) counters[deeper] = 0;
    if (!heading.id) heading.id = `wr_heading_${index}`;
    const number = counters.slice(0, level + 1).map((count) => String(count || 1)).join('.');
    entries.push({ level, number, text: (heading.textContent ?? '').trim(), heading });
  });

  const document_ref = root.ownerDocument;
  const box = document_ref.createElement('div');
  box.className = 'wr_toc';
  box.setAttribute('role', 'navigation');
  box.setAttribute('aria-label', 'Contents');
  const title = document_ref.createElement('div');
  title.className = 'wr_toc_title';
  const title_text = document_ref.createElement('h2');
  title_text.textContent = 'Contents';
  const toggle = document_ref.createElement('span');
  toggle.className = 'wr_toggle_wrap';
  const toggle_link = document_ref.createElement('a');
  toggle_link.href = '#';
  toggle_link.className = 'wr_toggle';
  toggle_link.setAttribute('role', 'button');
  toggle_link.textContent = 'hide';
  toggle.append(' [', toggle_link, ']');
  title.append(title_text, toggle);
  box.appendChild(title);

  const list = document_ref.createElement('ul');
  let current_list = list;
  const stack: HTMLUListElement[] = [list];
  let previous_level = 0;
  for (const entry of entries) {
    while (entry.level > previous_level) {
      const nested = document_ref.createElement('ul');
      const last_item = current_list.lastElementChild ?? current_list.appendChild(document_ref.createElement('li'));
      last_item.appendChild(nested);
      stack.push(nested);
      current_list = nested;
      previous_level += 1;
    }
    while (entry.level < previous_level) {
      stack.pop();
      current_list = stack[stack.length - 1] ?? list;
      previous_level -= 1;
    }
    const item = document_ref.createElement('li');
    item.className = `wr_toclevel_${entry.level + 1}`;
    const link = document_ref.createElement('a');
    link.href = '#';
    link.className = 'wr_toc_link';
    link.dataset['wr_heading'] = entry.heading.id;
    const number = document_ref.createElement('span');
    number.className = 'wr_tocnumber';
    number.textContent = entry.number;
    const text = document_ref.createElement('span');
    text.className = 'wr_toctext';
    text.textContent = entry.text;
    link.append(number, ' ', text);
    item.appendChild(link);
    current_list.appendChild(item);
  }
  box.appendChild(list);

  box.addEventListener('click', (event) => {
    const origin = event.target instanceof Element ? event.target : null;
    if (!origin) return;
    if (origin.closest('.wr_toggle')) {
      event.preventDefault();
      event.stopPropagation();
      const hidden = box.classList.toggle('wr_toc_hidden');
      toggle_link.textContent = hidden ? 'show' : 'hide';
      return;
    }
    const link = origin.closest<HTMLAnchorElement>('.wr_toc_link');
    if (link) {
      event.preventDefault();
      event.stopPropagation();
      const heading_id = link.dataset['wr_heading'] ?? '';
      const heading = Array.from(root.querySelectorAll<HTMLElement>('h2, h3, h4')).find((candidate) => candidate.id === heading_id);
      heading?.scrollIntoView({ block: 'start' });
    }
  });

  const first = entries[0]?.heading;
  if (first) {
    const anchor_node = first.parentElement?.tagName.toLowerCase() === 'section' && first.parentElement.firstElementChild === first
      ? first.parentElement
      : first;
    anchor_node.parentNode?.insertBefore(box, anchor_node);
  }
  return box;
}

function set_collapsed(element: HTMLElement, link: HTMLAnchorElement, collapsed: boolean): void {
  element.classList.toggle('wr_collapsed', collapsed);
  link.textContent = collapsed ? 'show' : 'hide';
  link.setAttribute('aria-expanded', String(!collapsed));
}

/** Adds [show]/[hide] to navboxes and other collapsible blocks. Navboxes start collapsed. */
export function wire_collapsibles(root: HTMLElement): number {
  const document_ref = root.ownerDocument;
  let count = 0;
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('.mw-collapsible'))) {
    const in_navbox = element.classList.contains('navbox-inner') || element.closest('.navbox') !== null;
    const collapsed =
      in_navbox ||
      element.classList.contains('mw-collapsed') ||
      element.classList.contains('autocollapse') ||
      element.classList.contains('collapsible-list');
    const wrap = document_ref.createElement('span');
    wrap.className = 'wr_collapse_toggle';
    const link = document_ref.createElement('a');
    link.href = '#';
    link.className = 'wr_toggle';
    link.setAttribute('role', 'button');
    wrap.append('[', link, ']');
    let header: Element | null = null;
    if (element.tagName === 'TABLE') {
      const first_row = element.querySelector(':scope > tbody > tr, :scope > thead > tr, :scope > tr');
      header = first_row?.querySelector(':scope > th, :scope > td') ?? null;
    } else {
      header = element.firstElementChild;
    }
    if (!header) continue;
    header.insertBefore(wrap, header.firstChild);
    set_collapsed(element, link, collapsed);
    link.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      set_collapsed(element, link, !element.classList.contains('wr_collapsed'));
    });
    count += 1;
  }
  return count;
}

/** Full pipeline used by the race view. */
export function render_article(root: HTMLElement, html: string): { link_count: number } {
  root.replaceChildren(sanitise_article_html(html, root.ownerDocument));
  wire_collapsibles(root);
  build_toc(root);
  return { link_count: root.querySelectorAll('a.wr_link').length };
}
