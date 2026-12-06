"""Strip file metadata before extraction (ADR 0008).

Report text is left alone (extraction needs it), but metadata the Patient never sees goes:
EXIF (camera, GPS location, timestamps), PNG text chunks and ICC profiles, and a PDF's document
information dictionary (author, producer, dates) and XMP metadata.
"""

from io import BytesIO

import pikepdf
from PIL import Image, ImageOps, UnidentifiedImageError

from medisynth.domain.uploads import MimeType

_JPEG_QUALITY = 95
_KEEP_IMAGE_INFO = ("transparency",)


class UnreadableFile(Exception):
    """The file is not a readable file of its declared type."""


def strip_metadata(content: bytes, mime_type: MimeType) -> bytes:
    """The same document without its metadata. Raises ``UnreadableFile``."""
    if mime_type == "application/pdf":
        return _strip_pdf(content)
    return _strip_image(content, "JPEG" if mime_type == "image/jpeg" else "PNG")


def _strip_pdf(content: bytes) -> bytes:
    try:
        with pikepdf.open(BytesIO(content)) as pdf:
            if "/Info" in pdf.trailer:
                del pdf.trailer["/Info"]
            for owner in (pdf.Root, *(page.obj for page in pdf.pages)):
                for key in ("/Metadata", "/PieceInfo"):
                    if key in owner:
                        del owner[key]
            out = BytesIO()
            pdf.save(out, fix_metadata_version=False, deterministic_id=True)
            return out.getvalue()
    except pikepdf.PdfError as e:
        raise UnreadableFile from e


def _strip_image(content: bytes, image_format: str) -> bytes:
    try:
        with Image.open(BytesIO(content)) as opened:
            if opened.format != image_format:
                raise UnreadableFile
            # Apply the EXIF orientation to the pixels before dropping EXIF, so photos stay upright.
            image = ImageOps.exif_transpose(opened)
            image.info = {k: v for k, v in image.info.items() if k in _KEEP_IMAGE_INFO}
            out = BytesIO()
            if image_format == "JPEG":
                image.save(out, "JPEG", quality=_JPEG_QUALITY)
            else:
                image.save(out, "PNG")
            return out.getvalue()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as e:
        raise UnreadableFile from e
