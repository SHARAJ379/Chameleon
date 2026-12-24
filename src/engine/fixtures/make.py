"""Draws the test images. Needs: pip install pillow pillow-heif

The files are committed, so this only has to run again when a fixture changes. Pillow and libheif
write them, not Chameleon's own codecs, so the tests don't check the codecs against themselves.
"""

import io
import math
import struct
from pathlib import Path

import pillow_heif
from PIL import Image, ImageCms, ImageDraw

HERE = Path(__file__).parent
WIDTH, HEIGHT = 96, 64
pillow_heif.register_heif_opener()


def scene() -> Image.Image:
    """Smooth areas, so that lossy formats stay close, and no symmetry, so that a flip shows."""
    image = Image.new("RGB", (WIDTH, HEIGHT))
    image.putdata(
        [(40 + x * 2, 60 + y * 2, 200 - x) for y in range(HEIGHT) for x in range(WIDTH)]
    )
    draw = ImageDraw.Draw(image)
    draw.rectangle((8, 8, 31, 31), fill=(220, 40, 40))
    draw.rectangle((56, 32, 87, 55), fill=(30, 160, 70))
    return image


def cutout() -> Image.Image:
    """The scene with a see-through right half."""
    image = scene().convert("RGBA")
    image.paste((0, 0, 0, 0), (WIDTH // 2, 0, WIDTH, HEIGHT))
    return image


def exif(orientation: int, thumbnail: bytes = b"") -> bytes:
    data = Image.Exif()
    data[0x010F] = "SecretCamera"
    data[0x0112] = orientation
    data.get_ifd(0x8825).update({1: "N", 2: (12.0, 58.0, 0.0), 3: "E", 4: (77.0, 35.0, 0.0)})
    raw = data.tobytes()
    if not thumbnail:
        return raw
    # Pillow can't write a thumbnail, so link a second directory by hand.
    tiff = bytearray(raw[6:] if raw.startswith(b"Exif") else raw)
    order = "<" if tiff[:2] == b"II" else ">"
    (first,) = struct.unpack_from(order + "I", tiff, 4)
    (count,) = struct.unpack_from(order + "H", tiff, first)
    struct.pack_into(order + "I", tiff, first + 2 + count * 12, len(tiff))
    start = len(tiff) + 2 + 2 * 12 + 4
    tiff += struct.pack(order + "H", 2)
    tiff += struct.pack(order + "HHII", 0x201, 4, 1, start)
    tiff += struct.pack(order + "HHII", 0x202, 4, 1, len(thumbnail))
    tiff += struct.pack(order + "I", 0) + thumbnail
    return b"Exif\0\0" + bytes(tiff)


def display_p3() -> bytes:
    """A minimal Display P3 profile with the standard primaries and the sRGB curve."""

    def s15(value: float) -> bytes:
        return struct.pack(">i", round(value * 65536))

    def xyz(*values: float) -> bytes:
        return b"XYZ \0\0\0\0" + b"".join(map(s15, values))

    curve = b"para\0\0\0\0" + struct.pack(">HH", 3, 0)
    curve += b"".join(map(s15, (2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045)))
    text = b"desc\0\0\0\0" + struct.pack(">I", 11) + b"Display P3\0" + bytes(78)
    tags = {
        b"desc": text + bytes(-len(text) % 4),
        b"cprt": b"text\0\0\0\0CC0\0",
        b"wtpt": xyz(0.9642, 1.0, 0.8249),
        b"rXYZ": xyz(0.51512, 0.2412, -0.00105),
        b"gXYZ": xyz(0.29198, 0.69225, 0.04189),
        b"bXYZ": xyz(0.1571, 0.06657, 0.78407),
        b"rTRC": curve,
        b"gTRC": curve,
        b"bTRC": curve,
    }
    table, body = struct.pack(">I", len(tags)), b""
    for name, data in tags.items():
        table += name + struct.pack(">II", 128 + 4 + 12 * len(tags) + len(body), len(data))
        body += data
    header = struct.pack(">I", 128 + len(table) + len(body)) + bytes(4)
    header += struct.pack(">I", 0x02400000) + b"mntrRGB XYZ " + bytes(12) + b"acsp"
    header += bytes(28) + s15(0.9642) + s15(1.0) + s15(0.8249)
    return header.ljust(128, b"\0") + table + body


def save(image: Image.Image, name: str, **options: object) -> None:
    image.save(HERE / name, **options)


def detailed() -> Image.Image:
    """Coloured speckle, which stays large when compressed, for testing file size limits."""
    state = 1
    pixels = []
    for y in range(750):
        for x in range(600):
            state = (state * 1103515245 + 12345) % 2**31
            n = (state >> 16) % 48
            pixels.append((60 + x // 5 + n, 40 + y // 6 + n, 180 - x // 6 + n))
    image = Image.new("RGB", (600, 750))
    image.putdata(pixels)
    return image


def signature() -> Image.Image:
    """A scribble on paper as a phone sees it: thin ink, uneven light and a little grain."""
    width, height = 900, 300
    ink = Image.new("L", (width * 3, height * 3), 0)
    points = []
    for step in range(1200):
        t = step / 1199
        x = 90 + 700 * t + 45 * math.sin(38 * t)
        y = 150 - 85 * math.cos(19 * t) * (1 - 0.7 * t) + 22 * math.sin(61 * t)
        points.append((x * 3, y * 3))
    ImageDraw.Draw(ink).line(points, fill=255, width=11, joint="curve")
    ImageDraw.Draw(ink).line([(330, 750), (2250, 690)], fill=255, width=9)
    ink = ink.resize((width, height), Image.Resampling.LANCZOS)
    state = 1
    pixels = []
    for y in range(height):
        for x in range(width):
            state = (state * 1103515245 + 12345) % 2**31
            paper = 236 - x // 60 - y // 30 + (state >> 16) % 7
            dark = ink.getpixel((x, y)) / 255
            pixels.append(tuple(round(paper + (c - paper) * dark) for c in (28, 32, 74)))
    image = Image.new("RGB", (width, height))
    image.putdata(pixels)
    return image


# How a picture is stored so that each of EXIF's numbers for "show it like this" puts it upright.
STORED = {
    2: Image.Transpose.FLIP_LEFT_RIGHT,
    3: Image.Transpose.ROTATE_180,
    4: Image.Transpose.FLIP_TOP_BOTTOM,
    5: Image.Transpose.TRANSPOSE,
    6: Image.Transpose.ROTATE_90,
    7: Image.Transpose.TRANSVERSE,
    8: Image.Transpose.ROTATE_270,
}


def save_turned(image: Image.Image) -> None:
    """AVIF has its own two properties for this, irot and imir, which Pillow writes instead."""
    for orientation, stored in STORED.items():
        data = Image.Exif()
        data[0x0112] = orientation
        name = f"turned-{orientation}.avif"
        save(image.transpose(stored), name, quality=95, subsampling="4:4:4", exif=data)


def main() -> None:
    save(detailed(), "detailed.jpg", quality=85)
    save(signature(), "signature.jpg", quality=85)
    plain, see_through = scene(), cutout()
    save(plain, "scene.png")
    save(plain, "scene.jpg", quality=95, subsampling=0)
    save(plain, "scene.webp", quality=95)
    save(plain, "scene.avif", quality=95, subsampling="4:4:4")
    save(plain, "scene.heic", quality=95, chroma=444)
    save(plain, "scene.bmp")
    save(plain.quantize(256, dither=Image.Dither.NONE), "scene.gif")

    save(see_through, "cutout.png")
    save(see_through, "cutout.webp", lossless=True)
    save(see_through, "cutout.avif", quality=95)
    save(plain.quantize(16, dither=Image.Dither.NONE), "palette.bmp")

    # Two frames that differ, so using the wrong one shows.
    blank = Image.new("RGB", plain.size, (0, 0, 0))
    for name in ("animated.gif", "animated.webp", "animated.png"):
        save(plain, name, save_all=True, append_images=[blank], duration=100)

    turned = plain.transpose(Image.Transpose.ROTATE_90)
    thumbnail = io.BytesIO()
    plain.resize((24, 16)).save(thumbnail, "JPEG")
    # Orientation 6 asks the viewer to turn the picture clockwise, which makes it the scene again.
    save(turned, "phone.jpg", quality=95, subsampling=0, exif=exif(6, thumbnail.getvalue()))
    save_turned(plain)
    save(plain, "located.heic", quality=95, chroma=444, exif=exif(1))
    save(plain, "located.webp", quality=95, exif=exif(1), xmp=b"<x:xmpmeta>SecretCamera</x:xmpmeta>")
    save(plain, "located.png", exif=exif(1))

    profile = display_p3()
    wide = ImageCms.profileToProfile(
        plain, ImageCms.createProfile("sRGB"), ImageCms.ImageCmsProfile(io.BytesIO(profile))
    )
    save(wide, "wide.png", icc_profile=profile)
    save(wide, "wide.jpg", quality=95, subsampling=0, icc_profile=profile)
    save(wide, "wide.heic", quality=95, chroma=444, icc_profile=profile)

    save(plain.convert("CMYK"), "cmyk.jpg")


main()
