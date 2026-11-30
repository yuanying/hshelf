package main

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yuanying/hshelf/internal/config"
	"github.com/yuanying/hshelf/web"
)

func TestThumbPreservesTheShapeOfADirectPage(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "混在/p1.png", stripedPage(t))
	writeFile(t, root, "混在/child/p1.png", pngPage(t))
	h := previewHandler(root, t.TempDir())
	w := get(t, h, "/api/thumbs/Comics/%E6%B7%B7%E5%9C%A8/0?images=direct", nil)
	if got := decodePreview(t, w).Bounds().Size(); got != (image.Point{X: 320, Y: 160}) {
		t.Errorf("thumbnail size = %v, want 320x160 for a 2:1 page", got)
	}
}

func TestCoverUsesCenterOfTheFirstReadablePageInNaturalOrder(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/p10.png", pngPage(t))
	writeFile(t, root, "Book/p2.png", stripedPage(t))
	writeFile(t, root, "Book/p1.jpg", []byte("<!DOCTYPE html>"))
	h := previewHandler(root, t.TempDir())
	cover := decodePreview(t, get(t, h, "/api/cover/Comics/Book", nil))
	if got := cover.Bounds().Size(); got != (image.Point{X: 288, Y: 384}) {
		t.Fatalf("cover size = %v, want 288x384", got)
	}
	for _, x := range []int{0, 144, 287} {
		r, g, b, _ := cover.At(x, 192).RGBA()
		if g < 0xc000 || r > 0x4000 || b > 0x4000 {
			t.Errorf("cover pixel at x=%d = (%04x, %04x, %04x), want green center of p2.png", x, r, g, b)
		}
	}
}

func TestRootCoverUsesTheFirstNonemptyBook(t *testing.T) {
	root := t.TempDir()
	writeZIP(t, root, "book1.cbz", []string{"notes.txt"}, nil)
	writeZIP(t, root, "book10.cbz", []string{"p1.png"}, pngPage(t))
	writeZIP(t, root, "book2.cbz", []string{"chapter/p1.png"}, stripedPage(t))
	h := previewHandler(root, t.TempDir())
	bookCover := get(t, h, "/api/cover/Comics/book2.cbz", nil)
	rootCover := get(t, h, "/api/cover/Comics", nil)
	if bookCover.Code != http.StatusOK || rootCover.Code != http.StatusOK || !bytes.Equal(bookCover.Body.Bytes(), rootCover.Body.Bytes()) {
		t.Fatalf("root and first nonempty book cover differ: statuses %d and %d", rootCover.Code, bookCover.Code)
	}
}

func TestRootCoverDescendsTheFirstFolderInNaturalOrder(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Series10/Volume/p1.png", pngPage(t))
	writeFile(t, root, "Series2/Story/Volume/p1.png", stripedPage(t))
	h := previewHandler(root, t.TempDir())
	want := get(t, h, "/api/cover/Comics/Series2/Story/Volume", nil)
	got := get(t, h, "/api/cover/Comics", nil)
	if got.Code != http.StatusOK || !bytes.Equal(got.Body.Bytes(), want.Body.Bytes()) {
		t.Fatalf("root cover = %d, want cover from Series2/Story/Volume", got.Code)
	}
}

func TestCoverDescendsIntoTheFirstFolderWithPagesAndSubfolders(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Shelf/A/own.png", stripedPage(t))
	writeFile(t, root, "Shelf/A/sub/p1.png", pngPage(t))
	writeFile(t, root, "Shelf/B/Empty/notes.txt", nil)
	h := previewHandler(root, t.TempDir())
	want := get(t, h, "/api/cover/Comics/Shelf/A", nil)
	got := get(t, h, "/api/cover/Comics/Shelf", nil)
	if got.Code != http.StatusOK || !bytes.Equal(got.Body.Bytes(), want.Body.Bytes()) {
		t.Fatalf("shelf cover = %d, want cover from A/own.png", got.Code)
	}
}

func TestCoverDoesNotBacktrackFromAnEmptyFirstFolder(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Shelf/Series2/Empty/notes.txt", nil)
	writeFile(t, root, "Shelf/Series10/Volume/p1.png", pngPage(t))
	assertJSON(t, get(t, previewHandler(root, t.TempDir()), "/api/cover/Comics/Shelf", nil), http.StatusNotFound, `{"error":"not_found"}`)
}

func TestCoverStopsDescendingAfterEightFolders(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Shelf/"+strings.Repeat("nested/", 9)+"p1.png", pngPage(t))
	assertJSON(t, get(t, previewHandler(root, t.TempDir()), "/api/cover/Comics/Shelf", nil), http.StatusNotFound, `{"error":"not_found"}`)
}

func TestCoverSkipsAChildBookWithNoReadablePages(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Shelf/Book1/p1.jpg", []byte("<!DOCTYPE html>"))
	writeZIP(t, root, "Shelf/Book2.cbz", []string{"p1.png"}, pngPage(t))
	decodePreview(t, get(t, previewHandler(root, t.TempDir()), "/api/cover/Comics/Shelf", nil))
}

func TestMissingCoverIsReusedUntilTheExploredDirectoryChanges(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Shelf/Series/Volume/notes.txt", nil)
	dir := filepath.Join(root, "Shelf", "Series", "Volume")
	oldTime := time.Date(2025, 1, 2, 3, 4, 5, 0, time.UTC)
	if err := os.Chtimes(dir, oldTime, oldTime); err != nil {
		t.Fatal(err)
	}
	h := previewHandler(root, t.TempDir())
	url := "/api/cover/Comics/Shelf"
	assertJSON(t, get(t, h, url, nil), http.StatusNotFound, `{"error":"not_found"}`)

	writeFile(t, root, "Shelf/Series/Volume/p1.png", pngPage(t))
	if err := os.Chtimes(dir, oldTime, oldTime); err != nil {
		t.Fatal(err)
	}
	assertJSON(t, get(t, h, url, nil), http.StatusNotFound, `{"error":"not_found"}`)

	newTime := oldTime.Add(time.Second)
	if err := os.Chtimes(dir, newTime, newTime); err != nil {
		t.Fatal(err)
	}
	decodePreview(t, get(t, h, url, nil))
}

func TestMissingCoverAppearsWhenSymlinkTargetIsCreated(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/notes.txt", nil)
	if err := os.Mkdir(filepath.Join(root, "Staging"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("../Staging/page.png", filepath.Join(root, "Book", "p1.png")); err != nil {
		t.Fatal(err)
	}
	h := previewHandler(root, t.TempDir())
	url := "/api/cover/Comics/Book"
	assertJSON(t, get(t, h, url, nil), http.StatusNotFound, `{"error":"not_found"}`)

	writeFile(t, root, "Staging/page.png", pngPage(t))
	decodePreview(t, get(t, h, url, nil))
}

func TestCoverReusesTheSelectedPageWhileDirectoryMTimesMatch(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Shelf/Series/Volume/p2.png", stripedPage(t))
	dir := filepath.Join(root, "Shelf", "Series", "Volume")
	mtime := time.Date(2025, 1, 2, 3, 4, 5, 0, time.UTC)
	if err := os.Chtimes(dir, mtime, mtime); err != nil {
		t.Fatal(err)
	}
	h := previewHandler(root, t.TempDir())
	url := "/api/cover/Comics/Shelf"
	first := get(t, h, url, nil)
	decodePreview(t, first)

	// Simulate a filesystem that has not yet exposed the directory change.
	writeFile(t, root, "Shelf/Series/Volume/p1.png", pngPage(t))
	if err := os.Chtimes(dir, mtime, mtime); err != nil {
		t.Fatal(err)
	}
	if got := get(t, h, url, nil); got.Code != http.StatusOK || !bytes.Equal(got.Body.Bytes(), first.Body.Bytes()) {
		t.Fatalf("cover after an undetected directory change = %d, want the previous cover", got.Code)
	}
}

func TestCoverWithoutPagesReturnsNotFound(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Empty/notes.txt", nil)
	assertJSON(t, get(t, previewHandler(root, t.TempDir()), "/api/cover/Comics/Empty", nil), http.StatusNotFound, `{"error":"not_found"}`)
}

func TestThumbReusesDiskCacheAcrossHandlers(t *testing.T) {
	root, cache := t.TempDir(), t.TempDir()
	page := stripedPage(t)
	writeFile(t, root, "Book/p1.png", page)
	mtime := time.Date(2025, 1, 2, 3, 4, 5, 0, time.UTC)
	filename := filepath.Join(root, "Book", "p1.png")
	if err := os.Chtimes(filename, mtime, mtime); err != nil {
		t.Fatal(err)
	}
	url := "/api/thumbs/Comics/Book/0"
	first := get(t, previewHandler(root, cache), url, nil)
	decodePreview(t, first)

	invalidPageWithSameSize := make([]byte, len(page))
	writeFile(t, root, "Book/p1.png", invalidPageWithSameSize)
	if err := os.Chtimes(filename, mtime, mtime); err != nil {
		t.Fatal(err)
	}
	second := get(t, previewHandler(root, cache), url, nil)
	if second.Code != http.StatusOK || !bytes.Equal(first.Body.Bytes(), second.Body.Bytes()) {
		t.Fatalf("thumbnail after reopening the cache = %d, want the cached JPEG", second.Code)
	}
}

func TestThumbInvalidatesTheETagWhenTheArchiveSizeChanges(t *testing.T) {
	root := t.TempDir()
	filename := filepath.Join(root, "Book.cbz")
	mtime := time.Date(2025, 1, 2, 3, 4, 5, 0, time.UTC)
	writeZIP(t, root, "Book.cbz", []string{"p1.png"}, pngPage(t))
	if err := os.Chtimes(filename, mtime, mtime); err != nil {
		t.Fatal(err)
	}
	h := previewHandler(root, t.TempDir())
	url := "/api/thumbs/Comics/Book.cbz/0"
	first := get(t, h, url, nil)
	decodePreview(t, first)
	etag := first.Header().Get("ETag")
	if etag == "" || first.Header().Get("Cache-Control") == "" {
		t.Fatal("thumbnail lacks HTTP cache headers")
	}
	if w := get(t, h, url, http.Header{"If-None-Match": {etag}}); w.Code != http.StatusNotModified {
		t.Errorf("unchanged archive conditional request = %d, want 304", w.Code)
	}

	writeZIP(t, root, "Book.cbz", []string{"p1.png"}, stripedPage(t))
	if err := os.Chtimes(filename, mtime, mtime); err != nil {
		t.Fatal(err)
	}
	second := get(t, h, url, http.Header{"If-None-Match": {etag}})
	decodePreview(t, second)
	if second.Header().Get("ETag") == etag || bytes.Equal(first.Body.Bytes(), second.Body.Bytes()) {
		t.Fatal("archive replacement with the same mtime returned a stale thumbnail")
	}
}

func TestThumbDoesNotReuseTheOldVersionAfterMtimeChanges(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/p1.png", stripedPage(t))
	h := previewHandler(root, t.TempDir())
	url := "/api/thumbs/Comics/Book/0"
	first := get(t, h, url, nil)
	decodePreview(t, first)
	mtime := time.Date(2025, 2, 3, 4, 5, 6, 0, time.UTC)
	if err := os.Chtimes(filepath.Join(root, "Book", "p1.png"), mtime, mtime); err != nil {
		t.Fatal(err)
	}
	second := get(t, h, url, nil)
	decodePreview(t, second)
	if first.Header().Get("ETag") == second.Header().Get("ETag") {
		t.Error("thumbnail kept the old ETag after the source mtime changed")
	}
}

func TestConcurrentCoverRequestsReceiveCompleteImages(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/p1.png", stripedPage(t))
	h := previewHandler(root, t.TempDir())
	for range 8 {
		t.Run("request", func(t *testing.T) {
			t.Parallel()
			decodePreview(t, get(t, h, "/api/cover/Comics/Book", nil))
		})
	}
}

func TestUnreadableThumbnailReturnsPlaceholderArtwork(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/p1.jpg", []byte("<!DOCTYPE html>"))
	w := get(t, previewHandler(root, t.TempDir()), "/api/thumbs/Comics/Book/0", nil)
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/svg+xml" || !bytes.Contains(w.Body.Bytes(), []byte("<svg")) {
		t.Errorf("fallback artwork = %d %q %s", w.Code, w.Header().Get("Content-Type"), w.Body.String())
	}
}

func TestCoverWithNoReadablePagesReturnsUnprocessableEntity(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/p1.jpg", []byte("<!DOCTYPE html>"))
	assertJSON(t, get(t, previewHandler(root, t.TempDir()), "/api/cover/Comics/Book", nil), http.StatusUnprocessableEntity, `{"error":"unreadable"}`)
}

func previewHandler(root, cache string) http.Handler {
	return newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}, Cache: cache}, nil)
}

func decodePreview(t *testing.T, w *httptest.ResponseRecorder) image.Image {
	t.Helper()
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("preview = %d %q, want a JPEG", w.Code, w.Header().Get("Content-Type"))
	}
	im, _, err := image.Decode(bytes.NewReader(w.Body.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	return im
}

func stripedPage(t *testing.T) []byte {
	t.Helper()
	im := image.NewRGBA(image.Rect(0, 0, 800, 400))
	for y := range 400 {
		for x := range 800 {
			c := color.RGBA{R: 255, A: 255}
			if x >= 200 && x < 600 {
				c = color.RGBA{G: 255, A: 255}
			}
			im.SetRGBA(x, y, c)
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, im); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}
