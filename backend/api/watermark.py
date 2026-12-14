from io import BytesIO

from PIL import Image, ImageDraw, ImageFont

from backend.api.config import WATERMARK_TEXT


def mark_layer(width:int, height:int, scale:int = 40) -> Image.Image:
    """A transparent picture of the given size with WATERMARK_TEXT in its bottom-right corner."""
    # Scales with the picture: 1/scale of the shorter side, readable on phones and on 4K alike.
    size = max(14, min(width, height) // scale)
    font = ImageFont.load_default(size = size)
    layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    left, top, right, bottom = draw.textbbox((0, 0), WATERMARK_TEXT, font = font)
    margin = size
    x = width - (right - left) - margin
    y = height - (bottom - top) - margin - top

    # A soft dark shadow keeps the white text readable on light backgrounds.
    shadow = max(1, size // 14)
    draw.text((x + shadow, y + shadow), WATERMARK_TEXT, font = font, fill = (0, 0, 0, 90))
    draw.text((x, y), WATERMARK_TEXT, font = font, fill = (255, 255, 255, 170))
    return layer


def mark_layer_png(width:int, height:int) -> bytes:
    """The video watermark: a full-frame transparent PNG that ffmpeg lays over every frame.
    A bit bigger than on pictures, since a clip is watched small on a phone."""
    out = BytesIO()
    mark_layer(width, height, scale = 30).save(out, "PNG")
    return out.getvalue()


def add_watermark(image_bytes:bytes) -> tuple[bytes, str]:
    """Puts WATERMARK_TEXT in the bottom-right corner. Returns (bytes, content type); PNG stays PNG,
    everything else becomes JPEG. CPU-bound, so call it with asyncio.to_thread."""
    image = Image.open(BytesIO(image_bytes))
    keep_png = image.format == "PNG"
    image = image.convert("RGBA")
    layer = mark_layer(*image.size)

    image = Image.alpha_composite(image, layer)
    out = BytesIO()
    if keep_png:
        image.save(out, "PNG", optimize = True)
        return out.getvalue(), "image/png"
    image.convert("RGB").save(out, "JPEG", quality = 92)
    return out.getvalue(), "image/jpeg"
