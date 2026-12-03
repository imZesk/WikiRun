"""MediaWiki title normalisation for English Wikipedia (main namespace only)."""

from __future__ import annotations

import re
from urllib.parse import quote, unquote

# Real namespaces (and their official aliases) whose pages never count as race articles.
non_article_namespaces = frozenset(
    name.lower()
    for name in (
        "Talk", "User", "User talk", "Wikipedia", "Wikipedia talk", "WP", "WT", "Project", "Project talk",
        "File", "File talk", "Image", "Image talk", "Media", "MediaWiki", "MediaWiki talk",
        "Template", "Template talk", "Help", "Help talk", "Category", "Category talk",
        "Portal", "Portal talk", "Draft", "Draft talk", "TimedText", "TimedText talk",
        "Module", "Module talk", "Special", "Gadget", "Gadget talk", "Gadget definition",
        "Gadget definition talk", "Event", "Event talk", "Book", "Book talk", "Education Program",
        "Education Program talk", "Topic",
    )
)

illegal_title_chars = re.compile(r"[<>\[\]{}|#\x00-\x1f\x7f\ufffd]")
# MediaWiki also rejects percent-escapes, "~~~" and relative-path titles ("." / ".." segments); rejecting them here
# means a title can never turn into a dot-segment that the HTTP client would collapse into another API path.
percent_escape = re.compile(r"%[0-9A-Fa-f]{2}")
relative_path_title = re.compile(r"(^|/)\.{1,2}(/|$)")
whitespace_run = re.compile(r"[\s_]+")
max_title_bytes = 255


def normalise_title(raw: str | None) -> str | None:
    """'albert_einstein' -> 'Albert einstein'; returns None for empty/illegal titles.

    Fragments ('Japan#History') are dropped. No percent-decoding here (see title_from_href).
    """
    if raw is None:
        return None
    text = raw.split("#", 1)[0]
    text = whitespace_run.sub(" ", text).strip()
    if text.startswith(":"):
        text = text[1:].strip()
    if not text or illegal_title_chars.search(text):
        return None
    if percent_escape.search(text) or "~~~" in text or relative_path_title.search(text):
        return None
    if len(text.encode("utf-8")) > max_title_bytes:
        return None
    first = text[0]
    upper = first.upper()
    if len(upper) == 1:
        text = upper + text[1:]
    return text


def namespace_prefix(title: str) -> str | None:
    if ":" not in title:
        return None
    prefix = title.split(":", 1)[0].strip()
    return prefix if prefix.lower() in non_article_namespaces else None


def is_article_title(title: str) -> bool:
    return namespace_prefix(title) is None


def title_from_href(href: str) -> str | None:
    """Parsoid wiki-link href ('./Caf%C3%A9#History') -> normalised title, or None."""
    if not href.startswith("./"):
        return None
    path = href[2:].split("#", 1)[0].split("?", 1)[0]
    if not path:
        return None
    return normalise_title(unquote(path))


def title_to_url_segment(title: str) -> str:
    """'Albert Einstein' -> 'Albert_Einstein' (safe for URLs / hash routes)."""
    return quote(title.replace(" ", "_"), safe="!$'()*,;:@/-._~")
