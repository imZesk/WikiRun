// Tiny DOM builder. Text is always set via textContent (no innerHTML with data).

type attr_value = string | number | boolean | null | undefined | ((event: Event) => void);
export type child_node = Node | string | number | null | undefined | false;

export function h<tag_name extends keyof HTMLElementTagNameMap>(
  tag: tag_name,
  attrs: Record<string, attr_value> = {},
  ...children: (child_node | child_node[])[]
): HTMLElementTagNameMap[tag_name] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on_') && typeof value === 'function') {
      element.addEventListener(key.slice(3), value as EventListener);
    } else if (value === true) {
      element.setAttribute(key, '');
    } else {
      element.setAttribute(key, String(value));
    }
  }
  append_children(element, children.flat());
  return element;
}

export function append_children(parent: Node, children: child_node[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear_element(element: Element): void {
  while (element.firstChild) element.removeChild(element.firstChild);
}

export function replace_children(element: Element, ...children: child_node[]): void {
  clear_element(element);
  append_children(element, children);
}

export function announce(message: string): void {
  const region = document.getElementById('sr_announcer');
  if (!region) return;
  region.textContent = '';
  // Next frame so screen readers notice repeated identical messages.
  window.requestAnimationFrame(() => {
    region.textContent = message;
  });
}

export function focus_heading(container: Element): void {
  const heading = container.querySelector<HTMLElement>('h1');
  if (!heading) return;
  heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: false });
}

export function loading_block(label = 'Loading'): HTMLElement {
  return h('div', { class: 'wr_loading', role: 'status' }, `${label}…`);
}
