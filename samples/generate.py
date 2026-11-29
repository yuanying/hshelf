import argparse
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from PIL import Image, ImageDraw, ImageFont


PORTRAIT = (600, 900)
SPREAD = (1200, 900)


def draw_page(number, color, size):
    image = Image.new("RGB", size, color)
    draw = ImageDraw.Draw(image)
    draw.rectangle((18, 18, image.width - 19, image.height - 19), outline="white", width=3)
    draw.text(
        (image.width // 2, image.height // 2),
        f"{number:03}",
        fill="white",
        font=ImageFont.load_default(size=160),
        anchor="mm",
    )
    return image


def write_comic(path, color, pages, extras=()):
    with ZipFile(path, "w") as archive:
        for name, number, size in pages:
            with BytesIO() as buffer:
                image = draw_page(number, color, size)
                image.save(buffer, format="JPEG" if name.endswith(".jpg") else "PNG")
                archive.writestr(name, buffer.getvalue())
        for name in extras:
            archive.writestr(name, "Synthetic non-image file.\n")


def main():
    parser = argparse.ArgumentParser(description="Generate a synthetic hshelf sample library.")
    parser.add_argument("output", type=Path, help="a new directory for the library")
    args = parser.parse_args()
    library = args.output
    try:
        library.mkdir(parents=True)
    except FileExistsError:
        parser.error(f"output already exists: {library}")

    comics = library / "comics"
    book = comics / "The Blue Hour"
    book.mkdir(parents=True)
    for name, number, size in (
        ("p1.png", 1, PORTRAIT),
        ("p2.jpg", 2, PORTRAIT),
        ("p10.png", 10, SPREAD),
    ):
        draw_page(number, "#1e3a8a", size).save(book / name)

    write_comic(comics / "Copper Sky.cbz", "#9a3412", (
        ("p1.png", 1, PORTRAIT),
        ("p2.jpg", 2, SPREAD),
        ("p3.png", 3, PORTRAIT),
    ))

    series = comics / "series"
    series.mkdir()
    write_comic(series / "Moss Trail.zip", "#166534", (
        ("chapter 1/p1.png", 1, PORTRAIT),
        ("chapter 1/p2.jpg", 2, SPREAD),
        ("chapter 2/p3.png", 3, PORTRAIT),
    ), extras=("notes.txt", "chapter 1/.DS_Store", "chapter 2/Thumbs.db"))

    (comics / "Unreadable.cbz").write_text("This is not a ZIP archive.\n", encoding="utf-8")

    gallery = library / "gallery"
    (gallery / "details").mkdir(parents=True)
    draw_page(1, "#6b21a8", SPREAD).save(gallery / "sample.webp")
    draw_page(2, "#6b21a8", PORTRAIT).save(gallery / "details" / "sample.jpg")


if __name__ == "__main__":
    main()
