// One click listener on the article container decides what every link does.
// Only <a class="wr_link" data-wr_target="..."> counts as a race move; anything
// else (inert spans, stray anchors, external links) is swallowed.

export interface link_delegation_options {
  on_follow: (target_title: string, link_text: string) => void;
  on_inert?: (reason: string) => void;
  /** While true (a move is in flight), clicks are ignored. */
  is_busy?: () => boolean;
}

export function race_target_of(element: Element | null): string | null {
  if (!element) return null;
  const link = element.closest('a.wr_link');
  if (!link) return null;
  const target = link.getAttribute('data-wr_target');
  return target && target.trim() ? target.trim() : null;
}

export function attach_link_delegation(root: HTMLElement, options: link_delegation_options): () => void {
  const handle_click = (event: MouseEvent): void => {
    const origin = event.target instanceof Element ? event.target : null;
    if (!origin || !root.contains(origin)) return;
    const anchor = origin.closest('a');
    const target = race_target_of(origin);
    if (target) {
      event.preventDefault();
      if (options.is_busy?.()) return;
      const link = origin.closest('a.wr_link');
      options.on_follow(target, (link?.textContent ?? target).trim());
      return;
    }
    if (anchor) {
      // Any other anchor is never a race move and must not navigate away.
      event.preventDefault();
      options.on_inert?.(anchor.getAttribute('title') || 'This link does not count in the race.');
      return;
    }
    const inert = origin.closest('.wr_inert');
    if (inert) {
      options.on_inert?.(inert.getAttribute('title') || 'This link does not count in the race.');
    }
  };
  // Middle-click / ctrl-click would open "#/wiki/..." in a new tab: block it.
  const handle_aux = (event: MouseEvent): void => {
    const origin = event.target instanceof Element ? event.target : null;
    if (origin?.closest('a')) event.preventDefault();
  };
  root.addEventListener('click', handle_click);
  root.addEventListener('auxclick', handle_aux);
  return () => {
    root.removeEventListener('click', handle_click);
    root.removeEventListener('auxclick', handle_aux);
  };
}
