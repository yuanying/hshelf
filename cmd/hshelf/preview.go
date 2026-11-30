package main

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/yuanying/hshelf/internal/library"
	"golang.org/x/image/draw"
)

type previewKind string

const (
	thumbPreview previewKind = "thumb"
	coverPreview previewKind = "cover"
)

type previewCache struct {
	dir    string
	ffmpeg string
	slots  chan struct{}
	mu     sync.Mutex
	calls  map[string]*previewCall
}

type previewCall struct {
	done chan struct{}
	err  error
}

func newPreviewCache(dir, ffmpeg string) *previewCache {
	return &previewCache{dir: dir, ffmpeg: ffmpeg, slots: make(chan struct{}, 2), calls: make(map[string]*previewCall)}
}

type previewSource struct {
	path, version string
	mtime         time.Time
	size          int64
	pixels        func() (io.Reader, error)
}

const unreadablePlaceholder = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><rect width="160" height="90" fill="#26313d"/><circle cx="80" cy="45" r="24" fill="#435464"/><path d="M80 31v17m0 7v4" stroke="#fff" stroke-width="4" stroke-linecap="round"/></svg>`

func (api libraryAPI) serveCover(w http.ResponseWriter, r *http.Request, id string) {
	err := api.OpenCover(id, func(page library.Page, index int) bool {
		return api.servePreview(w, r, page, index, coverPreview)
	})
	if err != nil {
		bookError(w, err)
	}
}

func (api libraryAPI) servePreview(w http.ResponseWriter, r *http.Request, page library.Page, index int, kind previewKind) bool {
	file, key, err := api.openPagePreview(page, index, kind)
	switch {
	case errors.Is(err, errNoVideoFrame):
		servePreviewIcon(w, r, videoPlaceholder)
	case errors.Is(err, library.ErrUnreadable):
		if kind == coverPreview {
			return false
		}
		servePreviewIcon(w, r, unreadablePlaceholder)
	case err != nil:
		log.Printf("preview cache: %v", err)
		apiError(w, http.StatusInternalServerError, "cache_unavailable")
	default:
		defer file.Close()
		w.Header().Set("Cache-Control", "private, no-cache")
		w.Header().Set("ETag", `"`+key+`"`)
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		http.ServeContent(w, r, "", time.Time{}, file)
	}
	return true
}

func servePreviewIcon(w http.ResponseWriter, r *http.Request, icon string) {
	w.Header().Set("Content-Type", "image/svg+xml")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	http.ServeContent(w, r, "", time.Time{}, strings.NewReader(icon))
}

func (api libraryAPI) openPagePreview(page library.Page, index int, kind previewKind) (*os.File, string, error) {
	if page.HasImage() {
		file, key, err := api.openImagePreview(page, index, kind)
		if !errors.Is(err, library.ErrUnreadable) || page.Video == nil {
			return file, key, err
		}
	}

	video, info, err := page.Video.Open()
	if err != nil {
		return nil, "", library.ErrUnreadable
	}
	defer video.Close()
	input := previewSource{path: video.Name(), version: "video-jpeg-v1", mtime: info.ModTime(), size: info.Size(),
		pixels: func() (io.Reader, error) { return extractVideoFrame(api.previews.ffmpeg, video) }}
	file, key, err := api.previews.open(input, page.Name, index, kind)
	if errors.Is(err, library.ErrUnreadable) {
		return nil, "", errNoVideoFrame
	}
	return file, key, err
}

func (api libraryAPI) openImagePreview(page library.Page, index int, kind previewKind) (*os.File, string, error) {
	source, err := page.OpenImage()
	if err != nil {
		return nil, "", library.ErrUnreadable
	}
	defer source.Close()
	input := previewSource{path: source.SourcePath, version: "jpeg-v1", mtime: source.ModTime, size: source.SourceSize,
		pixels: func() (io.Reader, error) { return source, nil }}
	return api.previews.open(input, page.Name, index, kind)
}

func (c *previewCache) open(source previewSource, name string, index int, kind previewKind) (*os.File, string, error) {
	sourcePath, err := filepath.Abs(source.path)
	if err != nil {
		return nil, "", err
	}
	stamp := fmt.Sprintf("%s %s %q %q %d %d %d", source.version, kind, sourcePath, name, index, source.mtime.UnixNano(), source.size)
	key := fmt.Sprintf("%x", sha256.Sum256([]byte(stamp)))
	filename := filepath.Join(c.dir, key+".jpg")
	file, err := os.Open(filename)
	if os.IsNotExist(err) {
		if err = c.ensure(filename, source.pixels, kind); err == nil {
			file, err = os.Open(filename)
		}
	}
	return file, key, err
}

func (c *previewCache) ensure(filename string, pixels func() (io.Reader, error), kind previewKind) error {
	c.mu.Lock()
	if call := c.calls[filename]; call != nil {
		c.mu.Unlock()
		<-call.done
		return call.err
	}
	call := &previewCall{done: make(chan struct{})}
	c.calls[filename] = call
	c.mu.Unlock()

	call.err = c.generate(filename, pixels, kind)

	c.mu.Lock()
	delete(c.calls, filename)
	close(call.done)
	c.mu.Unlock()
	return call.err
}

func (c *previewCache) generate(filename string, pixels func() (io.Reader, error), kind previewKind) error {
	if _, err := os.Stat(filename); !os.IsNotExist(err) {
		return err
	}
	c.slots <- struct{}{}
	defer func() { <-c.slots }()

	source, err := pixels()
	if err != nil {
		return err
	}
	im, err := resizePreview(source, kind)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(c.dir, 0700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(c.dir, ".preview-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if err := errors.Join(jpeg.Encode(tmp, im, &jpeg.Options{Quality: 82}), tmp.Close()); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), filename)
}

func resizePreview(source io.Reader, kind previewKind) (image.Image, error) {
	const (
		maxHeaderBytes = 1 << 20
		maxPixels      = 40_000_000
	)
	var header bytes.Buffer
	cfg, _, err := image.DecodeConfig(io.TeeReader(io.LimitReader(source, maxHeaderBytes), &header))
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > maxPixels/cfg.Height {
		return nil, library.ErrUnreadable
	}
	im, _, err := image.Decode(io.MultiReader(&header, source))
	if err != nil || im.Bounds().Empty() {
		return nil, library.ErrUnreadable
	}

	crop := im.Bounds()
	limit := image.Pt(320, 320)
	if kind == coverPreview {
		limit = image.Pt(288, 384)
		width, height := crop.Dx(), crop.Dy()
		if width*4 > height*3 {
			size := max(1, height*3/4)
			crop.Min.X += (width - size) / 2
			crop.Max.X = crop.Min.X + size
		} else {
			size := max(1, width*4/3)
			crop.Min.Y += (height - size) / 2
			crop.Max.Y = crop.Min.Y + size
		}
	}
	width, height := crop.Dx(), crop.Dy()
	if width > limit.X {
		width, height = limit.X, max(1, height*limit.X/width)
	}
	if height > limit.Y {
		width, height = max(1, width*limit.Y/height), limit.Y
	}

	dst := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.Draw(dst, dst.Bounds(), image.White, image.Point{}, draw.Src)
	draw.ApproxBiLinear.Scale(dst, dst.Bounds(), im, crop, draw.Over, nil)
	return dst, nil
}
