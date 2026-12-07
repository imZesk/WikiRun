// Wikipedia title helpers (English Wikipedia: first letter is case-insensitive).
// "minecraft_(video game)" -> "Minecraft (video game)"
export function normalize_title(raw: string): string {
  let title = raw.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const hash = title.indexOf('#');
  if (hash >= 0) title = title.slice(0, hash).trim();
  if (!title) return '';
  const first = String.fromCodePoint(title.codePointAt(0)!);
  return first.toUpperCase() + title.slice(first.length);
}

export function same_title(a: string, b: string): boolean {
  return normalize_title(a) === normalize_title(b);
}

// Path segment for knowledge_service: underscores for spaces, percent-encoded
// (a "/" inside a title such as "AC/DC" becomes %2F).
export function title_path_segment(title: string): string {
  return encodeURIComponent(normalize_title(title).replace(/ /g, '_'));
}
