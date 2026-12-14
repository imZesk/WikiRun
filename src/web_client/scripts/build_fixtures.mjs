// Dev tool: turns raw Parsoid HTML saved from en.wikipedia.org into the sanitised
// article fixtures used by mock mode (VITE_USE_MOCK=true). It mirrors what the
// knowledge_service sends: no scripts/styles, absolute image URLs, race-valid links
// as <a class="wr_link"> and everything else as <span class="wr_inert">.
//
// usage: node scripts/build_fixtures.mjs <raw_dir> <Title> [<Title> ...]
//   <raw_dir> must hold <Title>.html (rest.php/v1/page/<Title>/html),
//   <Title>.bare.json (rest.php/v1/page/<Title>/bare) and
//   <Title>.summary.json (api/rest_v1/page/summary/<Title>).
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const out_dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'mock', 'fixtures');
const [raw_dir, ...titles] = process.argv.slice(2);
if (!raw_dir || titles.length === 0) {
  console.error('usage: node scripts/build_fixtures.mjs <raw_dir> <Title> [...]');
  process.exit(1);
}

const non_article_namespaces = new Map([
  ['file', 'File page (not an article)'],
  ['image', 'File page (not an article)'],
  ['media', 'File page (not an article)'],
  ['category', 'Category page (not an article)'],
  ['help', 'Help page (not an article)'],
  ['wikipedia', 'Project page (not an article)'],
  ['wp', 'Project page (not an article)'],
  ['template', 'Template page (not an article)'],
  ['portal', 'Portal page (not an article)'],
  ['special', 'Special page (not an article)'],
  ['talk', 'Talk page (not an article)'],
  ['user', 'User page (not an article)'],
  ['user talk', 'Talk page (not an article)'],
  ['module', 'Module page (not an article)'],
  ['draft', 'Draft page (not an article)'],
  ['mediawiki', 'Interface page (not an article)'],
  ['template talk', 'Talk page (not an article)'],
  ['wikipedia talk', 'Talk page (not an article)'],
  ['category talk', 'Talk page (not an article)'],
  ['file talk', 'Talk page (not an article)'],
  ['timedtext', 'Media page (not an article)'],
]);

const allowed_attributes = new Set(['class', 'colspan', 'rowspan', 'scope', 'style', 'src', 'srcset', 'alt', 'width', 'height', 'title', 'lang', 'dir', 'href', 'loading', 'decoding', 'start', 'type', 'reversed']);
const removed_selectors = [
  'script', 'style', 'link', 'meta', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select',
  'noscript', 'template', 'audio', 'video', 'source', 'track', 'base',
  '.shortdescription', '.Z3988', '.mw-empty-elt', '.navbar', '.mw-editsection', '[style*="display:none"]',
];

export function normalise_title(raw) {
  const spaced = raw.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function fix_image_url(url) {
  let fixed = url.trim();
  if (fixed.startsWith('//')) fixed = `https:${fixed}`;
  fixed = fixed.replace('https://thumb.wikimedia.org/', 'https://upload.wikimedia.org/');
  return fixed.replace(/\?utm_[^ ]*/g, '');
}

function classify(anchor, page_title) {
  const rel = anchor.getAttribute('rel') ?? '';
  const href = anchor.getAttribute('href') ?? '';
  const classes = anchor.classList;
  if (rel.includes('mw:ExtLink') || classes.contains('external')) return { inert: 'External link (does not count in the race)' };
  if (rel.includes('Interwiki') || classes.contains('extiw')) return { inert: 'Link to another wiki (does not count in the race)' };
  if (classes.contains('new') || href.includes('redlink=1')) return { inert: 'This article does not exist yet (red link)' };
  if (anchor.closest('sup.reference, .mw-ref, .mw-cite-backlink')) return { inert: 'Reference note (does not count in the race)' };
  if (classes.contains('mw-selflink') || classes.contains('mw-selflink-fragment')) return { inert: 'Link to this same article' };
  if (!href.startsWith('./')) return { inert: href.startsWith('#') ? 'Link inside this page' : 'External link (does not count in the race)' };
  const [path_part] = href.slice(2).split(/[#?]/);
  let decoded;
  try {
    decoded = decodeURIComponent(path_part ?? '');
  } catch {
    return { inert: 'Unreadable link' };
  }
  if (!decoded) return { inert: 'Link inside this page' };
  const colon = decoded.indexOf(':');
  if (colon > 0) {
    const prefix = decoded.slice(0, colon).replace(/_/g, ' ').toLowerCase();
    const reason = non_article_namespaces.get(prefix);
    if (reason) return { inert: reason };
  }
  const target = normalise_title(decoded);
  if (target === normalise_title(page_title)) return { inert: 'Link to this same article' };
  return { target };
}

function build_one(title) {
  const raw = readFileSync(join(raw_dir, `${title}.html`), 'utf8');
  const bare = JSON.parse(readFileSync(join(raw_dir, `${title}.bare.json`), 'utf8'));
  const summary = JSON.parse(readFileSync(join(raw_dir, `${title}.summary.json`), 'utf8'));
  const window = new Window({ settings: { disableJavaScriptEvaluation: true, disableCSSFileLoading: true, disableJavaScriptFileLoading: true } });
  const document = window.document;
  document.write(raw);
  const body = document.body;
  for (const selector of removed_selectors) for (const node of [...body.querySelectorAll(selector)]) node.remove();

  const links = new Set();
  for (const anchor of [...body.querySelectorAll('a')]) {
    const verdict = classify(anchor, title);
    if (verdict.target) {
      links.add(verdict.target);
      const link = document.createElement('a');
      link.setAttribute('class', 'wr_link');
      link.setAttribute('href', `#/wiki/${verdict.target.replace(/ /g, '_')}`);
      link.setAttribute('data-wr_target', verdict.target);
      link.setAttribute('title', verdict.target);
      while (anchor.firstChild) link.appendChild(anchor.firstChild);
      anchor.replaceWith(link);
    } else {
      const span = document.createElement('span');
      const extra = anchor.classList.contains('mw-file-description') ? ' mw-file-description' : '';
      span.setAttribute('class', `wr_inert${extra}`);
      span.setAttribute('title', verdict.inert);
      while (anchor.firstChild) span.appendChild(anchor.firstChild);
      anchor.replaceWith(span);
    }
  }
  for (const image of body.querySelectorAll('img')) {
    const src = image.getAttribute('src');
    if (src) image.setAttribute('src', fix_image_url(src));
    const srcset = image.getAttribute('srcset');
    if (srcset) image.setAttribute('srcset', srcset.split(',').map((part) => {
      const [url, size] = part.trim().split(/\s+/);
      return `${fix_image_url(url)}${size ? ` ${size}` : ''}`;
    }).join(', '));
    image.setAttribute('loading', 'lazy');
    image.setAttribute('decoding', 'async');
  }
  for (const element of body.querySelectorAll('*')) {
    const tag = element.tagName.toLowerCase();
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const keep_id = name === 'id' && /^h[2-6]$/.test(tag);
      const keep_data = name === 'data-wr_target';
      if (keep_id || keep_data) continue;
      if (!allowed_attributes.has(name) || name.startsWith('on')) element.removeAttribute(attribute.name);
      else if (/^\s*javascript:/i.test(attribute.value)) element.removeAttribute(attribute.name);
    }
    if (tag === 'section') element.removeAttribute('class');
  }
  // collapse runs of whitespace-only text between blocks to keep fixtures small
  let html = body.innerHTML.replace(/\n{2,}/g, '\n');
  const display_title = summary.title ?? normalise_title(title);
  const fixture = {
    title: normalise_title(title),
    display_title,
    revision_id: bare.latest.id,
    revision_timestamp: bare.latest.timestamp,
    html,
    link_count: links.size,
    source_url: `https://en.wikipedia.org/wiki/${encodeURIComponent(normalise_title(title).replace(/ /g, '_'))}`,
    license: { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
    summary: {
      title: normalise_title(title),
      display_title,
      description: summary.description ?? '',
      extract: summary.extract ?? '',
      thumbnail_url: summary.thumbnail?.source ? fix_image_url(summary.thumbnail.source) : null,
    },
  };
  const file_name = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`;
  writeFileSync(join(out_dir, file_name), JSON.stringify(fixture));
  console.log(`${file_name}: ${links.size} race links, ${(html.length / 1024).toFixed(0)} KiB html`);
  window.close();
}

for (const title of titles) build_one(title);
