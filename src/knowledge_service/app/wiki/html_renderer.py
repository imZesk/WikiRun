"""Parsoid HTML -> safe article HTML for the SPA + the race-valid link set.

Two passes (defence in depth):
1. lxml structural pass: drop head/scripts/styles/media/hidden elements, rewrite every <a> into either a race link
   <a class="wr_link" href="#/wiki/Title" data-wr_target="Title"> or an inert <span class="wr_inert" title="reason">,
   rewrite images to absolute https://upload.wikimedia.org URLs, filter inline styles.
2. nh3 (ammonia) allowlist sanitiser as the final gate: only allowlisted tags/attributes survive, href must be a
   "#/wiki/" hash route, img src/srcset must be upload.wikimedia.org, no event handlers, no javascript: URLs,
   no <script>/<iframe>/<object>/<form>/<style>/<link>.

The race-valid link set is read back from the FINAL html, so validation can never accept a link the player
could not see and click.
"""

from __future__ import annotations

import html as html_lib
import re
from dataclasses import dataclass
from urllib.parse import urlsplit, urlunsplit

import lxml.html
import nh3

from app.wiki.titles import is_article_title, namespace_prefix, normalise_title, title_from_href, title_to_url_segment

render_version = 1

reason_external = "External link - not part of the race"
reason_anchor = "In-page link - not part of the race"
reason_red = "This article does not exist yet (red link)"
reason_interwiki = "Link to another wiki - not part of the race"
reason_self = "Link to the article you are already on"
reason_file = "Image description page - only encyclopedia articles count"
reason_other = "Not an article link"


def reason_namespace(prefix: str) -> str:
    return f"{prefix} page - only encyclopedia articles count"


allowed_image_hosts = {"upload.wikimedia.org", "thumb.wikimedia.org"}
image_host = "upload.wikimedia.org"

removed_tags = {
    "script", "style", "link", "meta", "noscript", "template", "iframe", "frame", "frameset", "object", "embed",
    "applet", "form", "input", "button", "textarea", "select", "option", "svg", "math", "canvas", "map", "area",
    "track", "source", "base", "title", "head", "dialog", "portal", "param", "keygen",
}
media_tags = {"audio", "video"}
void_tags = {"embed", "source", "track", "input", "meta", "link", "base", "area", "param", "keygen"}

allowed_tags = {
    "section", "div", "span", "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "a", "b", "i", "u", "s", "em",
    "strong", "small", "big", "sub", "sup", "abbr", "cite", "code", "pre", "kbd", "samp", "var", "q", "blockquote",
    "dl", "dt", "dd", "ul", "ol", "li", "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup",
    "col", "figure", "figcaption", "img", "bdi", "bdo", "mark", "ruby", "rt", "rp", "wbr", "time", "data", "del",
    "ins", "center", "dfn", "tt", "strike",
}
clean_content_tags = {
    "script", "style", "noscript", "template", "iframe", "object", "embed", "svg", "math", "textarea", "select",
    "audio", "video", "title", "head",
}
generic_attributes = {"class", "title", "lang", "dir", "style", "role", "aria-hidden", "aria-label"}
tag_attributes = {
    "*": generic_attributes,
    "a": {"href", "data-wr_target"},
    "img": {"src", "srcset", "alt", "width", "height", "loading", "decoding"},
    "td": {"colspan", "rowspan", "scope", "headers", "align", "valign"},
    "th": {"colspan", "rowspan", "scope", "headers", "align", "valign"},
    "tr": {"align", "valign"},
    "table": {"border", "cellpadding", "cellspacing", "align"},
    "col": {"span"},
    "colgroup": {"span"},
    "ol": {"start", "type", "reversed"},
    "li": {"value"},
    "time": {"datetime"},
    "data": {"value"},
}

allowed_style_properties = {
    "color", "background", "background-color", "text-align", "vertical-align", "float", "clear", "width",
    "min-width", "max-width", "height", "min-height", "max-height", "margin", "margin-top", "margin-right",
    "margin-bottom", "margin-left", "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
    "border", "border-top", "border-right", "border-bottom", "border-left", "border-width", "border-style",
    "border-color", "border-radius", "border-collapse", "border-spacing", "font", "font-size", "font-weight",
    "font-style", "font-family", "font-variant", "line-height", "text-decoration", "text-transform", "text-indent",
    "white-space", "display", "list-style", "list-style-type", "column-count", "column-width", "columns",
    "column-gap", "overflow", "overflow-x", "letter-spacing", "word-wrap", "word-break", "overflow-wrap",
    "table-layout", "empty-cells", "caption-side", "direction", "unicode-bidi", "writing-mode", "box-sizing",
    "flex", "flex-wrap", "flex-direction", "justify-content", "align-items", "gap",
}
dangerous_style_value = re.compile(r"url\s*\(|expression\s*\(|image-set|@import|javascript:|\\|/\*|<|>", re.I)
hidden_style = re.compile(r"display\s*:\s*none", re.I)
link_target_regex = re.compile(r'data-wr_target="([^"]*)"')


@dataclass(frozen=True, slots=True)
class rendered_article:
    html: str
    links: list[str]  # race-valid normalised titles, first appearance order, deduplicated


# ---------------------------------------------------------------- helpers


def filter_style(value: str) -> str | None:
    kept: list[str] = []
    for declaration in value.split(";"):
        if ":" not in declaration:
            continue
        name, _, prop_value = declaration.partition(":")
        name = name.strip().lower()
        prop_value = prop_value.strip()
        if name in allowed_style_properties and prop_value and not dangerous_style_value.search(prop_value):
            kept.append(f"{name}:{prop_value}")
    return ";".join(kept) or None


def rewrite_image_url(url: str | None) -> str | None:
    if not url:
        return None
    url = url.strip()
    if url.startswith("//"):
        url = "https:" + url
    try:
        parts = urlsplit(url)
    except ValueError:
        return None
    if parts.scheme not in ("https", "http") or parts.hostname not in allowed_image_hosts:
        return None
    if parts.username or parts.password or parts.port:
        return None
    return urlunsplit(("https", image_host, parts.path, "", ""))


def rewrite_srcset(value: str | None) -> str | None:
    if not value:
        return None
    candidates: list[str] = []
    for candidate in value.split(","):
        bits = candidate.strip().split()
        if not bits:
            continue
        url = rewrite_image_url(bits[0])
        if url is None:
            return None
        descriptor = bits[1] if len(bits) > 1 and re.fullmatch(r"\d+(\.\d+)?[wx]", bits[1]) else ""
        candidates.append(f"{url} {descriptor}".strip())
    return ", ".join(candidates) or None


def _drop(element) -> None:  # noqa: ANN001
    """Remove an element but keep its tail text."""
    if element.getparent() is not None:
        element.drop_tree()


def _make_inert(anchor, reason: str) -> None:  # noqa: ANN001
    anchor.tag = "span"
    anchor.attrib.clear()
    anchor.set("class", "wr_inert")
    anchor.set("title", reason)


def _make_race_link(anchor, target: str) -> None:  # noqa: ANN001
    anchor.attrib.clear()
    anchor.set("class", "wr_link")
    anchor.set("href", "#/wiki/" + title_to_url_segment(target))
    anchor.set("data-wr_target", target)
    anchor.set("title", target)


def classify_anchor(anchor, page_title: str) -> tuple[str | None, str | None]:  # noqa: ANN001
    """Return (race target, None) for a race-valid link or (None, inert reason)."""
    href = (anchor.get("href") or "").strip()
    rel = (anchor.get("rel") or "").split()
    classes = (anchor.get("class") or "").split()
    if not href:
        return None, reason_other
    if "mw:WikiLink/Interwiki" in rel or "extiw" in classes:
        return None, reason_interwiki
    if "mw:ExtLink" in rel or "mw:MediaLink" in rel or "external" in classes:
        return None, reason_external
    if href.startswith("#"):
        return None, reason_anchor
    if not href.startswith("./"):
        return None, reason_external
    if "new" in classes or "redlink=1" in href or "action=edit" in href:
        return None, reason_red
    if "mw-selflink-fragment" in classes:
        return None, reason_anchor
    if "mw-selflink" in classes or "selflink" in classes:
        return None, reason_self
    if "mw-file-description" in classes:
        return None, reason_file
    if "?" in href:
        return None, reason_other
    target = title_from_href(href)
    if target is None:
        return None, reason_other
    prefix = namespace_prefix(target)
    if prefix is not None:
        return None, reason_file if prefix.lower() in ("file", "image", "media") else reason_namespace(prefix)
    if not is_article_title(target):
        return None, reason_other
    if target == page_title:
        return None, reason_anchor if "#" in href else reason_self
    return target, None


def _attribute_filter(tag: str, attribute: str, value: str) -> str | None:
    if attribute == "href":
        return value if tag == "a" and value.startswith("#/wiki/") and '"' not in value else None
    if attribute == "data-wr_target":
        return value if tag == "a" else None
    if tag == "a" and attribute == "class":
        return "wr_link" if value == "wr_link" else None
    if attribute == "src":
        return value if tag == "img" and value.startswith(f"https://{image_host}/") else None
    if attribute == "srcset":
        if tag != "img":
            return None
        urls = [part.strip().split()[0] for part in value.split(",") if part.strip()]
        return value if urls and all(url.startswith(f"https://{image_host}/") for url in urls) else None
    if attribute == "style":
        return filter_style(value)
    if attribute == "loading":
        return "lazy"
    if attribute == "decoding":
        return "async"
    return value


_cleaner = nh3.Cleaner(
    tags=allowed_tags,
    clean_content_tags=clean_content_tags,
    attributes=tag_attributes,
    attribute_filter=_attribute_filter,
    strip_comments=True,
    link_rel=None,
    url_schemes={"https"},
    filter_style_properties=allowed_style_properties,
)


def sanitise_fragment(fragment: str) -> str:
    return _cleaner.clean(fragment)


def extract_links(final_html: str) -> list[str]:
    seen: dict[str, None] = {}
    for raw in link_target_regex.findall(final_html):
        title = normalise_title(html_lib.unescape(raw))
        if title is not None and title not in seen:
            seen[title] = None
    return list(seen)


# ---------------------------------------------------------------- main entry point


def render_article(raw_html: str, page_title: str) -> rendered_article:
    """Sanitise Parsoid HTML of page_title and rewrite its links for the race."""
    page_title = normalise_title(page_title) or page_title
    document = lxml.html.document_fromstring(raw_html)
    body = document.find("body")
    if body is None:
        body = document

    for element in list(body.iter(*removed_tags)):
        if element.getparent() is None:
            continue
        if element.tag in void_tags:
            element.drop_tag()  # libxml2 may nest following siblings inside unknown void tags: keep them
        else:
            _drop(element)
    for element in list(body.iter(*media_tags)):
        container = element
        for ancestor in element.iterancestors():
            typeof = ancestor.get("typeof") or ""
            if ancestor.tag == "figure" or typeof.startswith("mw:File"):
                container = ancestor
                break
        _drop(container)
    for element in list(body.iter()):
        if not isinstance(element.tag, str):  # comments / processing instructions
            _drop(element)
            continue
        style = element.get("style")
        if style and hidden_style.search(style):
            _drop(element)
            continue
        if (element.get("typeof") or "") == "mw:FallbackId" or "Z3988" in (element.get("class") or "").split():
            _drop(element)  # legacy anchors and COinS citation metadata (invisible, huge title attributes)

    for element in body.iter():
        if not isinstance(element.tag, str):
            continue
        classes = element.get("class")
        if classes:
            kept = [name for name in classes.split() if not name.lower().startswith("wr_")]
            if kept:
                element.set("class", " ".join(kept))
            else:
                del element.attrib["class"]
        style = element.get("style")
        if style is not None:
            filtered = filter_style(style)
            if filtered:
                element.set("style", filtered)
            else:
                del element.attrib["style"]
        for name in list(element.attrib):
            lowered = name.lower()
            if lowered.startswith("on") or lowered in ("id", "name", "about", "typeof", "resource") or lowered.startswith("data-"):
                del element.attrib[name]

    for anchor in list(body.iter("a")):
        target, reason = classify_anchor(anchor, page_title)
        if target is not None:
            _make_race_link(anchor, target)
        else:
            _make_inert(anchor, reason or reason_other)

    for image in list(body.iter("img")):
        src = rewrite_image_url(image.get("src"))
        if src is None:
            alt = (image.get("alt") or "").strip()
            classes = image.get("class") or ""
            if alt and "mwe-math-fallback" in classes:
                replacement = lxml.html.Element("code")
                replacement.set("class", "wr_math")
                replacement.text = alt
                replacement.tail = image.tail
                image.getparent().replace(image, replacement)
            else:
                _drop(image)
            continue
        srcset = rewrite_srcset(image.get("srcset"))
        keep = {name: image.get(name) for name in ("alt", "width", "height", "class") if image.get(name) is not None}
        image.attrib.clear()
        image.set("src", src)
        if srcset:
            image.set("srcset", srcset)
        for name, value in keep.items():
            image.set(name, value)
        image.set("loading", "lazy")
        image.set("decoding", "async")

    parts = [html_lib.escape(body.text)] if body.text else []
    parts.extend(lxml.html.tostring(child, encoding="unicode") for child in body)
    final_html = sanitise_fragment("".join(parts))
    return rendered_article(html=final_html, links=extract_links(final_html))
