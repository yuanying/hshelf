package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/yuanying/hshelf/internal/config"
	"github.com/yuanying/hshelf/web"
)

func TestVideoWithMatchingImageUsesTheImagePage(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/p1.png", pngPage(t))
	writeFile(t, root, "Book/p1.mp4", nil)
	h := previewHandler(root, t.TempDir())
	assertJSON(t, get(t, h, "/api/books/Comics/Book", nil), http.StatusOK, `{
		"path":"/Comics/Book","title":"Book","pages":[
			{"index":0,"kind":"video","name":"p1.png","width":2,"height":3,
			 "image":"/api/pages/Comics/Book/0","thumb":"/api/thumbs/Comics/Book/0","video":"/api/videos/Comics/Book/0"}
		]
	}`)
}

func TestVideoWithUnreadablePosterKeepsItsVideoLink(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/p1.jpg", []byte("<!DOCTYPE html>"))
	writeFile(t, root, "Book/p1.mp4", nil)
	h := previewHandler(root, t.TempDir())
	assertJSON(t, get(t, h, "/api/books/Comics/Book", nil), http.StatusOK, `{
		"path":"/Comics/Book","title":"Book","pages":[
			{"index":0,"kind":"video","name":"p1.jpg","width":16,"height":9,
			 "image":"/api/thumbs/Comics/Book/0","thumb":"/api/thumbs/Comics/Book/0","video":"/api/videos/Comics/Book/0"}
		]
	}`)
}

func TestStandaloneVideoSortsAmongImages(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Book/p1.png", pngPage(t))
	writeFile(t, root, "Book/p2.MOV", nil)
	writeFile(t, root, "Book/p10.png", pngPage(t))
	w := get(t, previewHandler(root, t.TempDir()), "/api/books/Comics/Book", nil)
	var book struct{ Pages []struct{ Name, Kind string } }
	if err := json.Unmarshal(w.Body.Bytes(), &book); w.Code != http.StatusOK || err != nil {
		t.Fatalf("book = %d %s", w.Code, w.Body.String())
	}
	var pages []string
	for _, page := range book.Pages {
		pages = append(pages, page.Kind+":"+page.Name)
	}
	if want := []string{"image:p1.png", "video:p2.MOV", "image:p10.png"}; !reflect.DeepEqual(pages, want) {
		t.Errorf("pages = %v, want %v", pages, want)
	}
}

func TestVideoOnlyFolderAppearsAsABook(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Clips/p1.mp4", nil)
	assertJSON(t, get(t, previewHandler(root, t.TempDir()), "/api/entries/Comics", nil), http.StatusOK, `{
		"path":"/Comics","breadcrumbs":[{"name":"Comics","path":"/Comics"}],
		"entries":[{"kind":"book-folder","name":"Clips","path":"/Comics/Clips","pageCount":1,"cover":"/api/cover/Comics/Clips"}]
	}`)
}

func TestVideoRangeReturnsOnlyTheRequestedBytes(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Clips/p1.MOV", []byte("video fixture"))
	w := get(t, previewHandler(root, t.TempDir()), "/api/videos/Comics/Clips/0", http.Header{"Range": {"bytes=6-8"}})
	if w.Code != http.StatusPartialContent || w.Body.String() != "fix" || w.Header().Get("Content-Type") != "video/quicktime" {
		t.Errorf("video range = %d %q %q", w.Code, w.Header().Get("Content-Type"), w.Body.String())
	}
}

func TestVideoWithoutFFmpegShowsTheFallbackArtwork(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Clips/p1.mp4", nil)
	h := newHandler(web.Dist, config.Config{
		Roots: []config.Root{{Name: "Comics", Path: root}}, Cache: t.TempDir(), FFmpeg: filepath.Join(root, "missing-ffmpeg"),
	}, nil)
	w := get(t, h, "/api/thumbs/Comics/Clips/0", nil)
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/svg+xml" || !bytes.Contains(w.Body.Bytes(), []byte("<svg")) {
		t.Errorf("fallback artwork = %d %q %s", w.Code, w.Header().Get("Content-Type"), w.Body.String())
	}
}

func TestVideoThumbnailUsesTenPercentWithOnlyFFmpeg(t *testing.T) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg is unavailable")
	}
	standalone := filepath.Join(t.TempDir(), "ffmpeg")
	if err := os.Symlink(ffmpeg, standalone); err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	body, err := exec.CommandContext(t.Context(), standalone, "-nostdin", "-v", "error", "-f", "lavfi", "-i",
		"color=c=red:s=64x32:r=10:d=2,drawbox=w=iw:h=ih:color=blue:t=fill:enable='between(t,0.19,0.29)'",
		"-c:v", "mpeg4", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1").Output()
	if err != nil {
		t.Fatalf("generate synthetic video: %v", err)
	}
	writeFile(t, root, "Clips/p1.mp4", body)
	h := newHandler(web.Dist, config.Config{
		Roots: []config.Root{{Name: "Comics", Path: root}}, Cache: t.TempDir(), FFmpeg: standalone,
	}, nil)
	im := decodePreview(t, get(t, h, "/api/thumbs/Comics/Clips/0", nil))
	r, g, b, _ := im.At(32, 16).RGBA()
	if b < 0xc000 || r > 0x4000 || g > 0x4000 {
		t.Errorf("thumbnail pixel = (%04x, %04x, %04x), want blue from 10%% into the video, not the red first frame", r, g, b)
	}
}

func TestVideoThumbnailIsReusedFromDiskWithoutFFmpeg(t *testing.T) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg is unavailable")
	}
	root, cache := t.TempDir(), t.TempDir()
	body, err := exec.CommandContext(t.Context(), ffmpeg, "-nostdin", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=64x32:rate=4:duration=1", "-c:v", "mpeg4", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1").Output()
	if err != nil {
		t.Fatalf("generate synthetic video: %v", err)
	}
	writeFile(t, root, "Clips/p1.mp4", body)
	cfg := config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}, Cache: cache, FFmpeg: ffmpeg}
	url := "/api/thumbs/Comics/Clips/0"
	first := get(t, newHandler(web.Dist, cfg, nil), url, nil)
	if im := decodePreview(t, first); im.Bounds().Dx() != 64 || im.Bounds().Dy() != 32 {
		t.Fatalf("thumbnail bounds = %v, want 64x32", im.Bounds())
	}
	cfg.FFmpeg = filepath.Join(root, "missing-ffmpeg")
	second := get(t, newHandler(web.Dist, cfg, nil), url, nil)
	if second.Code != http.StatusOK || !bytes.Equal(first.Body.Bytes(), second.Body.Bytes()) {
		t.Errorf("reopened cache = %d, want the prior JPEG", second.Code)
	}
}
