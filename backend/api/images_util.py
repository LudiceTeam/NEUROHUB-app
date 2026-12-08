"""Uploaded photos in formats AI models accept (PNG, JPEG, GIF, WebP).

HEIC (iPhone), AVIF, BMP and TIFF are converted to JPEG; data URLs get the real type instead
of always "image/jpeg"."""
import base64
import io
import logging
import math

logger = logging.getLogger(__name__)

MODEL_IMAGE_TYPES = {"image/jpeg", "image/png", "image/gif", "image/webp"}
MAX_SIDE = 4096   # larger photos are scaled down when they have to be converted anyway

try:
    from PIL import Image, ImageFilter, ImageOps
    try:
        from pillow_heif import register_heif_opener   # HEIC / HEIF support for Pillow
        register_heif_opener()
    except ImportError:
        logger.warning("pillow-heif is not installed: HEIC photos can't be converted")
except ImportError:   # Pillow missing: unsupported formats are rejected instead of converted
    Image = None


class UnsupportedImage(Exception):
    pass


def sniff_image_type(data:bytes) -> str:
    """Image type from the first bytes (enough for the formats models accept)."""
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:3] == b"GIF":
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return "image/jpeg"


def to_model_format(data:bytes, mime:str) -> tuple:
    """(bytes, mime) a model will accept. Blocking: run it with asyncio.to_thread."""
    if mime in MODEL_IMAGE_TYPES:
        return data, mime
    if Image is None:
        raise UnsupportedImage(mime)
    try:
        with Image.open(io.BytesIO(data)) as img:
            img = ImageOps.exif_transpose(img)        # keep the photo the right way up
            if img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            img.thumbnail((MAX_SIDE, MAX_SIDE))
            out = io.BytesIO()
            img.save(out, "JPEG", quality = 90, optimize = True)
            return out.getvalue(), "image/jpeg"
    except Exception as e:
        logger.warning("IMAGE CONVERT FAILED (%s): %s", mime, e)
        raise UnsupportedImage(mime)


# Video models check the pictures they get: Seedance 2.0 wants every side ≥ 300 px, Seedance 2.5 at least
# 90 000 pixels, and both refuse pictures longer than 2.5:1. Pictures outside that are fixed here, so a
# small avatar or a long screenshot still works instead of failing at the provider.
VIDEO_MIN_SIDE = 320
VIDEO_MAX_RATIO = 2.5


def fits_video(width:int, height:int) -> bool:
    return min(width, height) >= VIDEO_MIN_SIDE and max(width, height) / min(width, height) <= VIDEO_MAX_RATIO


def fit_for_video(data:bytes, mime:str) -> tuple:
    """(bytes, mime) of a picture every video model accepts: too long ones get blurred side fill up to 2.5:1,
    small ones are scaled up. Pictures that already fit come back untouched. Blocking: run it with asyncio.to_thread."""
    if Image is None:
        return data, mime
    try:
        with Image.open(io.BytesIO(data)) as img:
            if fits_video(*img.size):
                return data, mime
            img = ImageOps.exif_transpose(img)
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgba = img.convert("RGBA")
                img = Image.new("RGB", rgba.size, (255, 255, 255))   # transparent areas become white
                img.paste(rgba, mask = rgba.getchannel("A"))
            else:
                img = img.convert("RGB")

            w, h = img.size
            canvas_w = max(w, math.ceil(h / VIDEO_MAX_RATIO))
            canvas_h = max(h, math.ceil(w / VIDEO_MAX_RATIO))
            if (canvas_w, canvas_h) != (w, h):
                # The picture itself stays whole in the middle; the sides get a blurred copy of it.
                canvas = img.resize((canvas_w, canvas_h)).filter(ImageFilter.GaussianBlur(24))
                canvas.paste(img, ((canvas_w - w) // 2, (canvas_h - h) // 2))
                img = canvas

            scale = VIDEO_MIN_SIDE / min(img.size)
            if scale > 1:
                img = img.resize((math.ceil(img.width * scale), math.ceil(img.height * scale)), Image.LANCZOS)
            img.thumbnail((MAX_SIDE, MAX_SIDE))

            out = io.BytesIO()
            img.save(out, "JPEG", quality = 92)
            return out.getvalue(), "image/jpeg"
    except Exception as e:
        logger.warning("VIDEO IMAGE FIT FAILED (%s): %s", mime, e)
        return data, mime


def data_url(b64:str) -> str:
    """data: URL with the real image type of a base64-encoded image."""
    head = base64.b64decode(b64[:24] + "=" * (-len(b64[:24]) % 4))
    return f"data:{sniff_image_type(head)};base64,{b64}"
