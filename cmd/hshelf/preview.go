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
	dir   string
	slots chan struct{}
	mu    sync.Mutex
	calls map[string]*previewCall
}

type previewCall struct {
	done chan struct{}
	err  error
}

func newPreviewCache(dir string) *previewCache {
	return &previewCache{dir: dir, slots: make(chan struct{}, 2), calls: make(map[string]*previewCall)}
}

func (api libraryAPI) servePreview(w http.ResponseWriter, r *http.Request, page library.Page, index int, kind previewKind) {
	source, err := page.Open()
	if err != nil {
		bookError(w, err)
		return
	}
	defer source.Close()

	file, key, err := api.previews.open(source, page.Name, index, kind)
	if err != nil {
		if errors.Is(err, library.ErrUnreadable) {
			bookError(w, err)
		} else {
			log.Printf("preview cache: %v", err)
			apiError(w, http.StatusInternalServerError, "cache_unavailable")
		}
		return
	}
	defer file.Close()

	w.Header().Set("Cache-Control", "private, no-cache")
	w.Header().Set("ETag", `"`+key+`"`)
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, "", time.Time{}, file)
}

func (c *previewCache) open(source *library.PageSource, name string, index int, kind previewKind) (*os.File, string, error) {
	sourcePath, err := filepath.Abs(source.SourcePath)
	if err != nil {
		return nil, "", err
	}
	stamp := fmt.Sprintf("jpeg-v1 %s %q %q %d %d %d", kind, sourcePath, name, index, source.ModTime.UnixNano(), source.SourceSize)
	key := fmt.Sprintf("%x", sha256.Sum256([]byte(stamp)))
	filename := filepath.Join(c.dir, key+".jpg")
	file, err := os.Open(filename)
	if os.IsNotExist(err) {
		if err = c.ensure(filename, source, kind); err == nil {
			file, err = os.Open(filename)
		}
	}
	return file, key, err
}

func (c *previewCache) ensure(filename string, source io.Reader, kind previewKind) error {
	c.mu.Lock()
	if call := c.calls[filename]; call != nil {
		c.mu.Unlock()
		<-call.done
		return call.err
	}
	call := &previewCall{done: make(chan struct{})}
	c.calls[filename] = call
	c.mu.Unlock()

	call.err = c.generate(filename, source, kind)

	c.mu.Lock()
	delete(c.calls, filename)
	close(call.done)
	c.mu.Unlock()
	return call.err
}

func (c *previewCache) generate(filename string, source io.Reader, kind previewKind) error {
	if _, err := os.Stat(filename); !os.IsNotExist(err) {
		return err
	}
	c.slots <- struct{}{}
	defer func() { <-c.slots }()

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
