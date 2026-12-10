"""Avatar/banner processing: magic-byte sniffing, full Pillow decode, first frame, EXIF orientation applied then
stripped, centre crop, re-encode to WebP under a random name. Original bytes are never stored or served."""

from __future__ import annotations

import io
import os
import re
import secrets
import warnings
from pathlib import Path

from PIL import Image, ImageOps

media_name_pattern = re.compile(r"^[ab]_[0-9a-f]{32}\.webp$")

# kind -> (prefix, output size)
upload_kinds: dict[str, tuple[str, tuple[int, int]]] = {
    "avatar": ("a", (256, 256)),
    "banner": ("b", (1500, 500)),
}

allowed_formats = {"JPEG", "PNG", "WEBP", "GIF"}


class upload_error(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def sniff_format(head: bytes) -> str | None:
    if head.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if head[:6] in (b"GIF87a", b"GIF89a"):
        return "GIF"
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "WEBP"
    return None


def process_image(data: bytes, kind: str, max_bytes: int, max_pixels: int) -> bytes:
    if kind not in upload_kinds:
        raise upload_error(404, "unknown upload kind")
    if not data:
        raise upload_error(422, "file is empty")
    if len(data) > max_bytes:
        raise upload_error(413, f"file is larger than {max_bytes // (1024 * 1024)} MB")
    sniffed = sniff_format(data[:16])
    if sniffed is None:
        raise upload_error(415, "only JPEG, PNG, WebP and GIF images are accepted")
    _, size = upload_kinds[kind]
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data), formats=[sniffed]) as image:
                if image.format != sniffed:
                    raise upload_error(415, "file content does not match its image signature")
                width, height = image.size
                if width < 1 or height < 1 or width * height > max_pixels:
                    raise upload_error(422, "image dimensions are out of range")
                image.seek(0)  # first frame of animated GIF/WebP
                image.load()  # full decode: truncated or fake payloads fail here
                frame = ImageOps.exif_transpose(image) or image
                has_alpha = frame.mode in ("RGBA", "LA", "PA") or (frame.mode == "P" and "transparency" in frame.info)
                frame = frame.convert("RGBA" if has_alpha else "RGB")
                fitted = ImageOps.fit(frame, size, method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
                out = io.BytesIO()
                # a fresh image carries no EXIF/XMP/ICC metadata
                clean = Image.new(fitted.mode, fitted.size)
                clean.paste(fitted)
                clean.save(out, format="WEBP", quality=85, method=4)
                return out.getvalue()
    except upload_error:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise upload_error(422, "image dimensions are out of range") from None
    except Exception:
        raise upload_error(422, "file is not a valid image") from None


def random_media_name(kind: str) -> str:
    prefix, _ = upload_kinds[kind]
    return f"{prefix}_{secrets.token_hex(16)}.webp"


def safe_media_path(media_dir: str, file_name: str) -> Path | None:
    """Resolve a served file name; only names this service generates are accepted (no traversal possible)."""
    if not media_name_pattern.fullmatch(file_name or ""):
        return None
    base = Path(media_dir).resolve()
    path = (base / file_name).resolve()
    if path.parent != base:
        return None
    return path


def store_media(media_dir: str, kind: str, encoded: bytes) -> str:
    Path(media_dir).mkdir(parents=True, exist_ok=True)
    name = random_media_name(kind)
    path = safe_media_path(media_dir, name)
    assert path is not None
    temp = path.with_suffix(".tmp")
    with open(temp, "xb") as handle:
        handle.write(encoded)
    os.replace(temp, path)
    return name


def delete_media(media_dir: str, file_name: str | None) -> None:
    if not file_name:
        return
    path = safe_media_path(media_dir, file_name)
    if path is not None:
        try:
            path.unlink()
        except FileNotFoundError:
            pass
