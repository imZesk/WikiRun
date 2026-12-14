// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attach_link_delegation, race_target_of } from '../src/game/link_delegation';

function click(element: Element, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
  element.dispatchEvent(event);
  return event;
}

describe('link delegation', () => {
  let root: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = `<div id="article">
      <p>Made by <a class="wr_link" href="#/wiki/Mojang_Studios" data-wr_target="Mojang Studios"><i id="inner">Mojang</i> Studios</a>
      with a note<sup><span class="wr_inert" id="ref" title="Reference note (does not count in the race)">[1]</span></sup>
      and <a id="stray" href="https://example.org/" class="external">an outside site</a>
      and <a id="empty" class="wr_link" href="#/wiki/" data-wr_target=" ">nothing</a>.</p></div>
      <a id="outside" class="wr_link" data-wr_target="Elsewhere" href="#/wiki/Elsewhere">outside</a>`;
    root = document.getElementById('article')!;
  });

  it('follows race links, including clicks on nested elements', () => {
    const on_follow = vi.fn();
    attach_link_delegation(root, { on_follow });
    const event = click(document.getElementById('inner')!);
    expect(on_follow).toHaveBeenCalledWith('Mojang Studios', 'Mojang Studios');
    expect(event.defaultPrevented).toBe(true);
  });

  it('ignores clicks while busy but still prevents navigation', () => {
    const on_follow = vi.fn();
    attach_link_delegation(root, { on_follow, is_busy: () => true });
    const event = click(root.querySelector('a.wr_link')!);
    expect(on_follow).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('never counts inert spans or other anchors', () => {
    const on_follow = vi.fn();
    const on_inert = vi.fn();
    attach_link_delegation(root, { on_follow, on_inert });
    click(document.getElementById('ref')!);
    const stray = click(document.getElementById('stray')!);
    const empty = click(document.getElementById('empty')!);
    expect(on_follow).not.toHaveBeenCalled();
    expect(on_inert).toHaveBeenCalledWith('Reference note (does not count in the race)');
    expect(stray.defaultPrevented).toBe(true);
    expect(empty.defaultPrevented).toBe(true);
  });

  it('only listens inside its root and can be detached', () => {
    const on_follow = vi.fn();
    const detach = attach_link_delegation(root, { on_follow });
    click(document.getElementById('outside')!);
    expect(on_follow).not.toHaveBeenCalled();
    detach();
    click(root.querySelector('a.wr_link')!);
    expect(on_follow).not.toHaveBeenCalled();
  });

  it('reads the target title from data-wr_target', () => {
    expect(race_target_of(document.getElementById('inner'))).toBe('Mojang Studios');
    expect(race_target_of(document.getElementById('empty'))).toBeNull();
    expect(race_target_of(null)).toBeNull();
  });
});
