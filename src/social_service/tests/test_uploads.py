import io
import os
import struct
import zlib
from pathlib import Path

import pytest
from PIL import Image

from app.config import get_settings
from app.uploads import process_image, safe_media_path, upload_error
from tests.conftest import make_image, players

limit = 3 * 1024 * 1024


def decode(data: bytes) -> Image.Image:
    image = Image.open(io.BytesIO(data))
    image.load()
    return image


def test_avatar_is_cropped_to_256_webp():
    out = decode(process_image(make_image(800, 400), "avatar", limit, 40_000_000))
    assert out.format == "WEBP" and out.size == (256, 256)


def test_banner_is_1500_by_500():
    out = decode(process_image(make_image(1000, 1000, "JPEG"), "banner", limit, 40_000_000))
    assert out.size == (1500, 500)


def test_exif_is_stripped():
    exif = Image.Exif()
    exif[0x010F] = "SecretCameraMaker"
    exif[0x0112] = 6  # orientation: rotate 90
    source = make_image(400, 200, "JPEG", exif=exif.tobytes())
    assert b"SecretCameraMaker" in source
    encoded = process_image(source, "banner", limit, 40_000_000)
    assert b"SecretCameraMaker" not in encoded and b"Exif" not in encoded
    assert not decode(encoded).getexif()


def test_animated_gif_first_frame():
    frames = [Image.new("RGB", (60, 60), color) for color in ((255, 0, 0), (0, 0, 255))]
    out = io.BytesIO()
    frames[0].save(out, format="GIF", save_all=True, append_images=frames[1:], duration=100, loop=0)
    image = decode(process_image(out.getvalue(), "avatar", limit, 40_000_000)).convert("RGB")
    red, green, blue = image.getpixel((128, 128))
    assert red > 200 and blue < 60


@pytest.mark.parametrize("payload, status", [
    (b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", 415),
    (b"%PDF-1.7 not an image", 415),
    (b"<?php echo 'hi'; ?>", 415),
    (b"\x89PNG\r\n\x1a\n" + b"<script>alert(1)</script>" * 20, 422),  # PNG magic, garbage body (fake image)
    (b"GIF89a<html><script>alert(1)</script></html>", 422),  # GIF signature, not decodable
    (b"\xff\xd8\xff\xe0" + b"\x00" * 50, 422),  # truncated JPEG
    (b"", 422),
])
def test_rejects_non_images_and_fakes(payload, status):
    with pytest.raises(upload_error) as caught:
        process_image(payload, "avatar", limit, 40_000_000)
    assert caught.value.status_code == status


def test_polyglot_png_with_trailing_script_is_reencoded_clean():
    polyglot = make_image(64, 64) + b"<html><script>alert('xss')</script></html>"
    encoded = process_image(polyglot, "avatar", limit, 40_000_000)
    assert b"<script>" not in encoded and encoded[:4] == b"RIFF" and encoded[8:12] == b"WEBP"


def test_too_large_file_rejected():
    with pytest.raises(upload_error) as caught:
        process_image(b"\x89PNG\r\n\x1a\n" + b"0" * limit, "avatar", limit, 40_000_000)
    assert caught.value.status_code == 413


def _png_header_only(width: int, height: int) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IEND", b"")


def test_decompression_bomb_dimensions_rejected():
    with pytest.raises(upload_error) as caught:
        process_image(_png_header_only(30_000, 30_000), "avatar", limit, 40_000_000)
    assert caught.value.status_code == 422


def test_safe_media_path_rejects_traversal(tmp_path):
    assert safe_media_path(str(tmp_path), "../etc/passwd") is None
    assert safe_media_path(str(tmp_path), "a_" + "0" * 32 + ".webp/../../x") is None
    assert safe_media_path(str(tmp_path), "a_" + "g" * 32 + ".webp") is None
    assert safe_media_path(str(tmp_path), "c_" + "0" * 32 + ".webp") is None
    assert safe_media_path(str(tmp_path), "a_" + "0" * 32 + ".webp") == tmp_path.resolve() / ("a_" + "0" * 32 + ".webp")


def test_upload_flow_and_media_serving(client, game: players):
    game.register("ada")
    headers = game.headers("ada")
    response = client.post("/internal/me/avatar", files={"file": ("../../evil.php", make_image(500, 300), "image/png")}, headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    name = body["file"]
    assert body["avatar_url"] == f"/media/{name}" and name.startswith("a_") and name.endswith(".webp") and "evil" not in name
    media = client.get(f"/internal/media/{name}")
    assert media.status_code == 200 and media.headers["content-type"] == "image/webp"
    assert "immutable" in media.headers["cache-control"] and media.headers["x-content-type-options"] == "nosniff"
    assert decode(media.content).size == (256, 256)
    assert client.get("/internal/profiles/ada").json()["avatar_url"] == f"/media/{name}"

    second = client.post("/internal/me/avatar", files={"file": ("x.jpg", make_image(300, 300, "JPEG"), "image/jpeg")}, headers=headers).json()
    assert second["file"] != name
    assert not (Path(get_settings().media_dir) / name).exists()  # replaced file removed

    deleted = client.delete("/internal/me/avatar", headers=headers)
    assert deleted.json() == {"deleted": True}
    assert client.get(f"/internal/media/{second['file']}").status_code == 404
    assert client.get("/internal/profiles/ada").json()["avatar_url"] is None


def test_upload_rejections_over_http(client, game: players):
    game.register("ada")
    headers = game.headers("ada")
    fake = client.post("/internal/me/banner", files={"file": ("x.png", b"\x89PNG\r\n\x1a\nnope", "image/png")}, headers=headers)
    assert fake.status_code == 422 and fake.json()["error"] == "validation_error"
    svg = client.post("/internal/me/avatar", files={"file": ("x.svg", b"<svg/>", "image/svg+xml")}, headers=headers)
    assert svg.status_code == 415 and svg.json()["error"] == "unsupported_media_type"
    big = client.post("/internal/me/avatar", files={"file": ("x.png", b"\x89PNG\r\n\x1a\n" + os.urandom(limit + 100_000), "image/png")},
                      headers=headers)
    assert big.status_code == 413
    assert client.post("/internal/me/avatar", files={"file": ("x.png", make_image(10, 10), "image/png")}).status_code == 401
    assert os.listdir(get_settings().media_dir) == [] or all(n.endswith(".webp") for n in os.listdir(get_settings().media_dir))


def test_media_bad_names_404(client):
    for name in ("..%2F..%2Fetc%2Fpasswd", "a_123.webp", "x.png", "a_" + "0" * 32 + ".webp"):
        assert client.get(f"/internal/media/{name}").status_code == 404


def test_old_avatar_is_deleted_only_after_commit(client, game: players, monkeypatch):
    from app.db import session_scope
    from app.models import profile
    from app.routers import me_router

    user_id = game.register("ada")
    headers = game.headers("ada")
    first = client.post("/internal/me/avatar", files={"file": ("a.png", make_image(300, 300), "image/png")}, headers=headers).json()
    media_dir = Path(get_settings().media_dir)
    seen = []
    real_delete = me_router.delete_media

    def checking_delete(directory, name):
        if name == first["file"]:
            with session_scope() as session:  # a fresh session sees only committed data
                seen.append(session.get(profile, user_id).avatar_file)
        real_delete(directory, name)

    monkeypatch.setattr(me_router, "delete_media", checking_delete)
    second = client.post("/internal/me/avatar", files={"file": ("b.png", make_image(300, 300), "image/png")}, headers=headers).json()
    assert seen == [second["file"]]  # the new name was already committed when the old file went
    assert not (media_dir / first["file"]).exists() and (media_dir / second["file"]).exists()


def test_failed_upload_transaction_keeps_the_old_file(client, game: players, monkeypatch):
    from fastapi.testclient import TestClient

    from app.routers import me_router

    game.register("ada")
    headers = game.headers("ada")
    first = client.post("/internal/me/avatar", files={"file": ("a.png", make_image(300, 300), "image/png")}, headers=headers).json()
    media_dir = Path(get_settings().media_dir)
    before = set(os.listdir(media_dir))

    def broken(*_args, **_kwargs):
        raise RuntimeError("database went away")

    monkeypatch.setattr(me_router, "_check_customiser", broken)
    lenient = TestClient(client.app, raise_server_exceptions=False)
    response = lenient.post("/internal/me/avatar", files={"file": ("b.png", make_image(300, 300), "image/png")}, headers=headers)
    assert response.status_code == 500
    assert (media_dir / first["file"]).exists()
    assert set(os.listdir(media_dir)) == before  # the orphan new file was cleaned up
    assert client.get("/internal/me/profile", headers=headers).json()["avatar_url"] == f"/media/{first['file']}"


def test_delete_avatar_is_committed_before_the_file_goes(client, game: players, monkeypatch):
    from app.db import session_scope
    from app.models import profile
    from app.routers import me_router

    user_id = game.register("ada")
    headers = game.headers("ada")
    first = client.post("/internal/me/avatar", files={"file": ("a.png", make_image(300, 300), "image/png")}, headers=headers).json()
    seen = []
    real_delete = me_router.delete_media

    def checking_delete(directory, name):
        with session_scope() as session:
            seen.append(session.get(profile, user_id).avatar_file)
        real_delete(directory, name)

    monkeypatch.setattr(me_router, "delete_media", checking_delete)
    assert client.delete("/internal/me/avatar", headers=headers).json() == {"deleted": True}
    assert seen == [None]
    assert not (Path(get_settings().media_dir) / first["file"]).exists()
