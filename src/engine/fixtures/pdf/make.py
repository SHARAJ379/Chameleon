"""Draws the test PDFs. Needs: pip install pillow reportlab pypdf cryptography"""

import io
import random
from pathlib import Path

from PIL import Image
from pypdf import PdfReader, PdfWriter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

HERE = Path(__file__).parent
SIZE = (300, 400)


def photo() -> ImageReader:
    """A detailed picture, so that compressing it saves a lot."""
    random.seed(1)
    image = Image.new("RGB", (600, 400))
    image.putdata(
        [
            (x % 256, (y // 2 + random.randrange(30)) % 256, 90 + random.randrange(40))
            for y in range(400)
            for x in range(600)
        ]
    )
    data = io.BytesIO()
    image.save(data, "JPEG", quality=98)
    data.seek(0)
    return ImageReader(data)


def pdf(name: str, pages: int, picture: ImageReader | None = None, text: bool = True) -> None:
    canvas = Canvas(str(HERE / name), pagesize=SIZE)
    canvas.setTitle("SecretTitle")
    canvas.setAuthor("SecretAuthor")
    for number in range(1, pages + 1):
        if text:
            canvas.setFont("Helvetica-Bold", 36)
            canvas.drawString(30, 340, f"Page {number}")
            canvas.linkURL("https://example.org/", (30, 330, 180, 370))
        if picture:
            canvas.setFillColorRGB(0.8, 0.1, 0.1)
            canvas.drawImage(picture, 30, 60, 240, 160)
        canvas.showPage()
    canvas.save()


def encrypt(source: str, name: str, user: str, owner: str) -> None:
    writer = PdfWriter(clone_from=PdfReader(HERE / source))
    writer.encrypt(user, owner, algorithm="AES-256")
    writer.write(HERE / name)


def main() -> None:
    pdf("text.pdf", 3)
    pdf("photo.pdf", 2, photo())
    pdf("scanned.pdf", 1, photo(), text=False)
    pdf("long.pdf", 120)
    encrypt("text.pdf", "locked.pdf", "open-sesame", "owner")
    encrypt("text.pdf", "restricted.pdf", "", "owner")
    (HERE / "corrupt.pdf").write_bytes(b"%PDF-1.7\n" + bytes(range(256)) * 4)
    (HERE / "truncated.pdf").write_bytes((HERE / "photo.pdf").read_bytes()[:3000])


main()
