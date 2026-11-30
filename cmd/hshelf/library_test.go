package main

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/yuanying/hshelf/internal/config"
	"github.com/yuanying/hshelf/web"
)

func TestLibraryRootsUseConfiguredNamesAsIDs(t *testing.T) {
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "A+B", Path: t.TempDir()}, {Name: "別の棚", Path: t.TempDir()}}}, nil)
	assertJSON(t, get(t, h, "/api/roots", nil), http.StatusOK, `{
		"roots": [
			{"name":"A+B","path":"/A+B","cover":"/api/cover/A%2BB"},
			{"name":"別の棚","path":"/別の棚","cover":"/api/cover/%E5%88%A5%E3%81%AE%E6%A3%9A"}
		]
	}`)
}

func TestEntriesGroupFoldersBeforeNaturallySortedBooks(t *testing.T) {
	root := t.TempDir()
	page := pngPage(t)
	writeFile(t, root, "series/f10/nested/note.txt", nil)
	writeFile(t, root, "series/f2/nested/note.txt", nil)
	writeFile(t, root, "series/b10/p1.png", page)
	writeFile(t, root, "series/b2/p1.png", page)
	writeFile(t, root, "series/b2/.hidden/inside.png", page)
	writeFile(t, root, "series/.hidden/p1.png", page)
	writeFile(t, root, "series/note.txt", nil)
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, nil)
	assertJSON(t, get(t, h, "/api/entries/Comics/series", nil), http.StatusOK, `{
		"path":"/Comics/series",
		"breadcrumbs":[{"name":"Comics","path":"/Comics"},{"name":"series","path":"/Comics/series"}],
		"entries":[
			{"kind":"folder","name":"f2","path":"/Comics/series/f2","cover":"/api/cover/Comics/series/f2"},
			{"kind":"folder","name":"f10","path":"/Comics/series/f10","cover":"/api/cover/Comics/series/f10"},
			{"kind":"book-folder","name":"b2","path":"/Comics/series/b2","pageCount":1,"cover":"/api/cover/Comics/series/b2"},
			{"kind":"book-folder","name":"b10","path":"/Comics/series/b10","pageCount":1,"cover":"/api/cover/Comics/series/b10"}
		]
	}`)
}

func TestBrokenArchiveDoesNotHideReadableBooks(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "broken.cbz", []byte("not a ZIP"))
	writeZIP(t, root, "readable.ZIP", []string{"chapter1/p1.png", "notes.txt"}, pngPage(t))
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, nil)
	assertJSON(t, get(t, h, "/api/entries/Comics", nil), http.StatusOK, `{
		"path":"/Comics","breadcrumbs":[{"name":"Comics","path":"/Comics"}],
		"entries":[
			{"kind":"archive","name":"broken.cbz","path":"/Comics/broken.cbz","error":"unreadable","pageCount":0,"cover":null},
			{"kind":"archive","name":"readable.ZIP","path":"/Comics/readable.ZIP","pageCount":1,"cover":"/api/cover/Comics/readable.ZIP"}
		]
	}`)
}

func TestImageOnlyRootCanBeOpenedFromItsShelf(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "p1.png", pngPage(t))
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, nil)
	assertJSON(t, get(t, h, "/api/entries/Comics", nil), http.StatusOK, `{
		"path":"/Comics","breadcrumbs":[{"name":"Comics","path":"/Comics"}],
		"entries":[{"kind":"folder-images","name":"このフォルダの画像","path":"/Comics","pageCount":1,"cover":"/api/cover/Comics"}]
	}`)
	assertJSON(t, get(t, h, "/api/books/Comics?images=direct", nil), http.StatusOK, `{
		"path":"/Comics","title":"Comics",
		"pages":[{"index":0,"kind":"image","name":"p1.png","width":2,"height":3,
			"image":"/api/pages/Comics/0?images=direct","thumb":"/api/thumbs/Comics/0?images=direct"}]
	}`)
}

func TestMixedFolderDirectBookIncludesOnlyItsOwnImages(t *testing.T) {
	root := t.TempDir()
	page := pngPage(t)
	writeFile(t, root, "A+B #1/p1.png", page)
	writeFile(t, root, "A+B #1/child/p2.png", page)
	writeFile(t, root, "A+B #1/nested/subfolder/notes.txt", nil)
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, nil)
	assertJSON(t, get(t, h, "/api/entries/Comics/A%2BB%20%231", nil), http.StatusOK, `{
		"path":"/Comics/A+B #1",
		"breadcrumbs":[{"name":"Comics","path":"/Comics"},{"name":"A+B #1","path":"/Comics/A+B #1"}],
		"entries":[
			{"kind":"folder-images","name":"このフォルダの画像","path":"/Comics/A+B #1","pageCount":1,"cover":"/api/cover/Comics/A%2BB%20%231"},
			{"kind":"folder","name":"nested","path":"/Comics/A+B #1/nested","cover":"/api/cover/Comics/A%2BB%20%231/nested"},
			{"kind":"book-folder","name":"child","path":"/Comics/A+B #1/child","pageCount":1,"cover":"/api/cover/Comics/A%2BB%20%231/child"}
		]
	}`)
	assertJSON(t, get(t, h, "/api/books/Comics/A%2BB%20%231?images=direct", nil), http.StatusOK, `{
		"path":"/Comics/A+B #1","title":"A+B #1",
		"pages":[{"index":0,"kind":"image","name":"p1.png","width":2,"height":3,
			"image":"/api/pages/Comics/A%2BB%20%231/0?images=direct","thumb":"/api/thumbs/Comics/A%2BB%20%231/0?images=direct"}]
	}`)
	w := get(t, h, "/api/pages/Comics/A%2BB%20%231/0?images=direct", nil)
	if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), page) {
		t.Fatalf("direct image = %d, want the original image bytes", w.Code)
	}
}

func TestBookFolderOrdersImagePagesNaturally(t *testing.T) {
	root := t.TempDir()
	page := pngPage(t)
	for _, name := range []string{"p10.png", "p2.png", "p1.png", ".hidden.png", "notes.txt"} {
		writeFile(t, root, "Book/"+name, page)
	}
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, nil)
	assertJSON(t, get(t, h, "/api/books/Comics/Book", nil), http.StatusOK, `{
		"path":"/Comics/Book","title":"Book","pages":[
			{"index":0,"kind":"image","name":"p1.png","width":2,"height":3,"image":"/api/pages/Comics/Book/0","thumb":"/api/thumbs/Comics/Book/0"},
			{"index":1,"kind":"image","name":"p2.png","width":2,"height":3,"image":"/api/pages/Comics/Book/1","thumb":"/api/thumbs/Comics/Book/1"},
			{"index":2,"kind":"image","name":"p10.png","width":2,"height":3,"image":"/api/pages/Comics/Book/2","thumb":"/api/thumbs/Comics/Book/2"}
		]
	}`)
}

func TestBookKeepsAnUnreadablePageAtItsOriginalIndex(t *testing.T) {
	root := t.TempDir()
	page := pngPage(t)
	writeFile(t, root, "Book/p1.png", page)
	writeFile(t, root, "Book/p2.jpg", []byte("<!DOCTYPE html><title>Download failed</title>"))
	writeFile(t, root, "Book/p3.png", page)
	h := previewHandler(root, t.TempDir())
	assertJSON(t, get(t, h, "/api/books/Comics/Book?images=direct", nil), http.StatusOK, `{
		"path":"/Comics/Book","title":"Book","pages":[
			{"index":0,"kind":"image","name":"p1.png","width":2,"height":3,"image":"/api/pages/Comics/Book/0?images=direct","thumb":"/api/thumbs/Comics/Book/0?images=direct"},
			{"index":1,"kind":"unreadable","name":"p2.jpg","thumb":"/api/thumbs/Comics/Book/1?images=direct"},
			{"index":2,"kind":"image","name":"p3.png","width":2,"height":3,"image":"/api/pages/Comics/Book/2?images=direct","thumb":"/api/thumbs/Comics/Book/2?images=direct"}
		]
	}`)
}

func TestOriginalPageDoesNotServeHTMLDisguisedAsAnImage(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/p1.jpg", []byte("<!DOCTYPE html>"))
	assertJSON(t, get(t, previewHandler(root, t.TempDir()), "/api/pages/Comics/Book/0", nil), http.StatusUnprocessableEntity, `{"error":"unreadable"}`)
}

func TestArchiveFlattensVisibleImagesAcrossChaptersInNaturalOrder(t *testing.T) {
	root := t.TempDir()
	writeZIP(t, root, "Chapters.cbz", []string{
		"chapter10/p1.png", "chapter2/p10.png", "chapter2/p2.png", "chapter1/.extras/page.png", "chapter1/notes.txt", "chapter2/p2.mp4",
	}, pngPage(t))
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, nil)
	w := get(t, h, "/api/books/Comics/Chapters.cbz", nil)
	var book struct {
		Pages []struct{ Name, Kind string }
	}
	if err := json.Unmarshal(w.Body.Bytes(), &book); w.Code != http.StatusOK || err != nil {
		t.Fatalf("archive book = %d %s", w.Code, w.Body.String())
	}
	var names []string
	for _, page := range book.Pages {
		names = append(names, page.Kind+":"+page.Name)
	}
	if want := []string{"image:chapter2/p2.png", "image:chapter2/p10.png", "image:chapter10/p1.png"}; !reflect.DeepEqual(names, want) {
		t.Errorf("archive pages = %v, want %v", names, want)
	}
}

func TestWebPBookReportsImageDimensions(t *testing.T) {
	root := t.TempDir()
	page, err := base64.StdEncoding.DecodeString("UklGRh4AAABXRUJQVlA4TBEAAAAvAUAAAAfQ//73v/+BiOh/AAA=")
	if err != nil {
		t.Fatal(err)
	}
	writeFile(t, root, "Book/p1.webp", page)
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, nil)
	assertJSON(t, get(t, h, "/api/books/Comics/Book", nil), http.StatusOK, `{
		"path":"/Comics/Book","title":"Book","pages":[
			{"index":0,"kind":"image","name":"p1.webp","width":2,"height":2,"image":"/api/pages/Comics/Book/0","thumb":"/api/thumbs/Comics/Book/0"}
		]
	}`)
}

func TestArchivePageSupportsRangeAndRevalidation(t *testing.T) {
	root := t.TempDir()
	page := pngPage(t)
	writeZIP(t, root, "Book.cbz", []string{"p1.png"}, page)
	mtime := time.Date(2025, 1, 2, 3, 4, 5, 0, time.UTC)
	if err := os.Chtimes(filepath.Join(root, "Book.cbz"), mtime, mtime); err != nil {
		t.Fatal(err)
	}
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, nil)
	url := "/api/pages/Comics/Book.cbz/0"
	w := get(t, h, url, http.Header{"Range": {"bytes=1-4"}})
	if w.Code != http.StatusPartialContent || !bytes.Equal(w.Body.Bytes(), page[1:5]) {
		t.Fatalf("archive page range = %d %x, want 206 %x", w.Code, w.Body.Bytes(), page[1:5])
	}
	if got := w.Header().Get("Content-Type"); got != "image/png" {
		t.Errorf("Content-Type = %q, want image/png", got)
	}
	if got := w.Header().Get("Last-Modified"); got != mtime.Format(http.TimeFormat) {
		t.Errorf("Last-Modified = %q, want archive mtime", got)
	}
	etag := w.Header().Get("ETag")
	if etag == "" {
		t.Fatal("missing ETag")
	}
	if w := get(t, h, url, http.Header{"If-None-Match": {etag}}); w.Code != http.StatusNotModified {
		t.Errorf("conditional request = %d, want 304", w.Code)
	}
}

func TestLibraryAPIRejectsPathsOutsideTheNamedRoot(t *testing.T) {
	base := t.TempDir()
	root := filepath.Join(base, "library")
	outside := filepath.Join(base, "other")
	writeFile(t, root, "Book/p1.png", pngPage(t))
	writeFile(t, outside, "p1.png", pngPage(t))
	if err := os.Symlink("../other", filepath.Join(root, "other")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("../../other/p1.png", filepath.Join(root, "Book", "p0.png")); err != nil {
		t.Fatal(err)
	}
	h := newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, nil)
	for _, url := range []string{
		"/api/entries/Comics/../other", "/api/books/Comics/%2e%2e/other", "/api/entries/Comics//other", "/api/entries/Comics/%2Fother",
		"/api/entries/Comics/other", "/api/pages/Comics/other/0", "/api/pages/Comics/Book/1",
	} {
		t.Run(url, func(t *testing.T) {
			assertJSON(t, get(t, h, url, nil), http.StatusNotFound, `{"error":"not_found"}`)
		})
	}
	w := get(t, h, "/api/entries/Comics", nil)
	if w.Code != http.StatusOK || strings.Contains(w.Body.String(), "/Comics/other") {
		t.Fatalf("escaping symlink must not appear in entries: %d %s", w.Code, w.Body.String())
	}
}

func get(t *testing.T, handler http.Handler, url string, headers http.Header) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(http.MethodGet, url, nil)
	if headers != nil {
		r.Header = headers
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

func assertJSON(t *testing.T, w *httptest.ResponseRecorder, status int, want string) {
	t.Helper()
	if w.Code != status || w.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("response = %d %s, want JSON with status %d", w.Code, w.Body.String(), status)
	}
	var gotJSON, wantJSON any
	if err := json.Unmarshal(w.Body.Bytes(), &gotJSON); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(want), &wantJSON); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(gotJSON, wantJSON) {
		t.Fatalf("JSON = %s, want %s", w.Body.String(), want)
	}
}

func pngPage(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 2, 3))); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func writeFile(t *testing.T, root, name string, data []byte) {
	t.Helper()
	filename := filepath.Join(root, name)
	if err := os.MkdirAll(filepath.Dir(filename), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filename, data, 0644); err != nil {
		t.Fatal(err)
	}
}

func writeZIP(t *testing.T, root, name string, members []string, data []byte) {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, name := range members {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write(data); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	writeFile(t, root, name, buf.Bytes())
}
