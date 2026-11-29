# Synthetic sample library

Generate a library for development, tests, and screenshots. The generator
does not read any existing image collection. It draws large page numbers on
colored backgrounds and writes all files to a new directory.

## Generate the library

From the repository root, use Python 3 and Pillow 10.1 or newer:

```sh
python3 -m venv /tmp/hshelf-samples-venv
/tmp/hshelf-samples-venv/bin/python -m pip install 'Pillow>=10.1'
/tmp/hshelf-samples-venv/bin/python samples/generate.py /tmp/hshelf-library
```

Point your viewer at `/tmp/hshelf-library`. Choose a different output path to
generate the library again. The script refuses an existing path and does not
overwrite files. The Python generator's output is not tracked in Git.

## E2E video fixture

The reader's browser tests copy `samples/e2e/p1.mp4` to `Clips/p1.mp4` in the
temporary library. The tests do not need FFmpeg. To regenerate the two-second
64 × 32 test pattern, run this command from the repository root with FFmpeg
9.1 and the `libx264` encoder:

```sh
ffmpeg -y -nostdin -v error -f lavfi -i 'testsrc=size=64x32:rate=4:duration=2' \
    -c:v libx264 -pix_fmt yuv420p -movflags +faststart samples/e2e/p1.mp4
```

## Try these cases

| Path relative to the library | What to check |
| --- | --- |
| `comics/The Blue Hour/` | The image-only folder opens as a comic. Natural sorting gives `p1.png`, `p2.jpg`, then `p10.png`, with labels 001, 002, and 010. The last image is a landscape spread. |
| `comics/Copper Sky.cbz` | Open an archive with pages at its root and a landscape spread between two portrait pages. |
| `comics/series/Moss Trail.zip` | Find images in both chapter folders, keep their page order, and skip `notes.txt`, `.DS_Store`, and `Thumbs.db`. |
| `comics/Unreadable.cbz` | A non-ZIP file with a comic extension should not prevent browsing the other items. |
| `gallery/` | Browse a loose WebP image and a subfolder with a JPEG alongside the comics. |

To check the two readable archives without starting the viewer, run:

```sh
unzip -t '/tmp/hshelf-library/comics/Copper Sky.cbz'
unzip -t '/tmp/hshelf-library/comics/series/Moss Trail.zip'
```
