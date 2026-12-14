// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { build_toc, render_article, sanitise_article_html, wire_collapsibles } from '../src/game/article_renderer';

describe('sanitise_article_html (client defence in depth)', () => {
  it('removes scripts, handlers and javascript: urls', () => {
    const fragment = sanitise_article_html(
      '<p onclick="alert(1)">hi<script>alert(2)</script><iframe src="x"></iframe>' +
        '<a class="wr_link" data-wr_target="Sweden" href="javascript:alert(3)">Sweden</a>' +
        '<img src="https://evil.example/x.png" onerror="alert(4)"><img src="https://upload.wikimedia.org/a.png"></p>',
    );
    const holder = document.createElement('div');
    holder.appendChild(fragment);
    expect(holder.querySelector('script, iframe')).toBeNull();
    expect(holder.innerHTML).not.toMatch(/onclick|onerror|javascript:/);
    expect(holder.querySelector('a.wr_link')?.getAttribute('href')).toBe('#/wiki/Sweden');
    const images = holder.querySelectorAll('img');
    expect(images[0]?.hasAttribute('src')).toBe(false);
    expect(images[1]?.getAttribute('src')).toBe('https://upload.wikimedia.org/a.png');
    expect(images[1]?.getAttribute('loading')).toBe('lazy');
  });

  it('turns every non-race anchor into an inert span', () => {
    const holder = document.createElement('div');
    holder.appendChild(sanitise_article_html('<a class="external" href="https://example.org">site</a><a href="./File:X.png">file</a>'));
    expect(holder.querySelectorAll('a').length).toBe(0);
    expect(holder.querySelectorAll('span.wr_inert').length).toBe(2);
    expect(holder.textContent).toBe('sitefile');
  });
});

describe('wiki furniture', () => {
  it('builds a numbered Contents box before the first section', () => {
    const root = document.createElement('div');
    root.innerHTML = '<section><p>Lead</p></section><section><h2 id="A">A</h2><section><h3 id="A1">A one</h3></section></section><section><h2 id="B">B</h2></section>';
    const toc = build_toc(root);
    expect(toc).not.toBeNull();
    const numbers = Array.from(root.querySelectorAll('.wr_tocnumber')).map((node) => node.textContent);
    expect(numbers).toEqual(['1', '1.1', '2']);
    expect(root.children[1]).toBe(toc);
  });

  it('collapses navboxes by default and toggles them', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="navbox"><table class="mw-collapsible autocollapse navbox-inner"><tbody><tr><th>Title</th></tr><tr><td>row</td></tr></tbody></table></div>';
    expect(wire_collapsibles(root)).toBe(1);
    const table = root.querySelector('table')!;
    expect(table.classList.contains('wr_collapsed')).toBe(true);
    const toggle = root.querySelector<HTMLAnchorElement>('.wr_toggle')!;
    expect(toggle.textContent).toBe('show');
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(table.classList.contains('wr_collapsed')).toBe(false);
    expect(toggle.textContent).toBe('hide');
  });

  it('renders a real sanitised Wikipedia fixture with race links only', () => {
    const fixture = JSON.parse(readFileSync(resolve(__dirname, '../src/mock/fixtures/markus_persson.json'), 'utf8')) as { html: string };
    const root = document.createElement('div');
    const { link_count } = render_article(root, fixture.html);
    expect(link_count).toBeGreaterThan(100);
    expect(root.querySelector('a:not(.wr_link):not(.wr_toggle):not(.wr_toc_link)')).toBeNull();
    expect(root.querySelector('script, style, iframe')).toBeNull();
    expect(root.querySelector('a.wr_link[data-wr_target="Minecraft"]')).not.toBeNull();
    expect(root.querySelector('.wr_toc')).not.toBeNull();
  });
});
