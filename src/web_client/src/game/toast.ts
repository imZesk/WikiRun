import { h } from './dom_helpers';

export type toast_kind = 'info' | 'success' | 'error';

/**
 * Old-wiki "usermessage" box above the page heading (the yellow
 * "You have new messages" strip), used for notices that come and go.
 */
export function show_toast(message: string, kind: toast_kind = 'info', duration_ms = 6000): void {
  const stack = document.getElementById('wr_site_notice');
  if (!stack) return;
  const close_link = h('a', { href: '#', class: 'wr_notice_close', 'aria-label': 'Dismiss' }, 'dismiss');
  const notice = h(
    'div',
    { class: `wr_usermessage wr_usermessage_${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    h('span', {}, message),
    ' ',
    h('span', { class: 'wr_notice_actions' }, '[', close_link, ']'),
  );
  const remove = (): void => notice.remove();
  close_link.addEventListener('click', (event) => {
    event.preventDefault();
    remove();
  });
  stack.replaceChildren(notice);
  window.setTimeout(remove, duration_ms);
}

export function clear_toasts(): void {
  document.getElementById('wr_site_notice')?.replaceChildren();
}
