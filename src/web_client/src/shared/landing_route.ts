// Which visitors see the full-bleed landing instead of the app shell.

export const landing_path = '/welcome';

/** The landing shows at /welcome for everyone, and at / for visitors who are not logged in. */
export function shows_landing(pathname: string, logged_in: boolean): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (path === landing_path) return true;
  return path === '/' && !logged_in;
}
