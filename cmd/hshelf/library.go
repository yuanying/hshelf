package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/png"
	"io"
	"mime"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"

	"github.com/yuanying/hshelf/internal/library"
	"github.com/yuanying/hshelf/internal/reading"
	_ "golang.org/x/image/webp"
)

type location struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

type shelfEntry struct {
	location
	Kind      library.Kind `json:"kind"`
	Cover     *string      `json:"cover"`
	PageCount *int         `json:"pageCount,omitempty"`
	Error     string       `json:"error,omitempty"`
}

type bookPage struct {
	Index  int              `json:"index"`
	Kind   library.PageKind `json:"kind"`
	Name   string           `json:"name"`
	Width  int              `json:"width,omitempty"`
	Height int              `json:"height,omitempty"`
	Image  string           `json:"image,omitempty"`
	Thumb  string           `json:"thumb"`
	Video  string           `json:"video,omitempty"`
}

type libraryAPI struct {
	library.Library
	previews *previewCache
	reading  *reading.Store
}

func (api libraryAPI) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	apiPath, ok := strings.CutPrefix(r.URL.EscapedPath(), "/api/")
	if !ok {
		apiError(w, http.StatusNotFound, "not_found")
		return
	}
	if apiPath == "roots" {
		if allowRead(w, r) {
			api.serveRoots(w)
		}
		return
	}

	route, tail, _ := strings.Cut(apiPath, "/")
	index := 0
	switch route {
	case "entries", "books", "cover", "reading", "position":
	case "pages", "thumbs", "videos":
		tail, index, ok = splitPagePath(tail)
		if !ok {
			apiError(w, http.StatusNotFound, "not_found")
			return
		}
	default:
		apiError(w, http.StatusNotFound, "not_found")
		return
	}
	id, ok := decodeID(tail)
	if !ok {
		apiError(w, http.StatusNotFound, "not_found")
		return
	}
	switch route {
	case "reading":
		api.serveReading(w, r, id)
		return
	case "position":
		api.servePosition(w, r, id)
		return
	}
	if !allowRead(w, r) {
		return
	}
	if route == "entries" {
		api.serveEntries(w, id)
		return
	}

	direct := r.URL.Query().Get("images") == "direct"
	var book *library.Book
	var err error
	if route == "cover" {
		book, err = api.OpenCover(id)
	} else {
		book, err = api.OpenBook(id, direct)
	}
	if err != nil {
		bookError(w, err)
		return
	}
	defer book.Close()
	switch route {
	case "books":
		serveBook(w, id, book, direct)
		return
	case "cover":
		api.serveCover(w, r, book)
		return
	}
	if index >= len(book.Pages) {
		apiError(w, http.StatusNotFound, "not_found")
		return
	}
	page := book.Pages[index]
	switch route {
	case "pages":
		servePage(w, r, id, index, page)
	case "videos":
		serveVideo(w, r, page.Video)
	case "thumbs":
		api.servePreview(w, r, page, index, thumbPreview)
	}
}

func splitPagePath(tail string) (string, int, bool) {
	slash := strings.LastIndexByte(tail, '/')
	if slash < 0 {
		return "", 0, false
	}
	index, err := strconv.ParseUint(tail[slash+1:], 10, strconv.IntSize-1)
	return tail[:slash], int(index), err == nil
}

func allowRead(w http.ResponseWriter, r *http.Request) bool {
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		return true
	}
	w.Header().Set("Allow", "GET, HEAD")
	apiError(w, http.StatusMethodNotAllowed, "method_not_allowed")
	return false
}

func (api libraryAPI) serveRoots(w http.ResponseWriter) {
	type rootEntry struct {
		location
		Cover string `json:"cover"`
	}
	names := api.RootNames()
	roots := make([]rootEntry, 0, len(names))
	for _, name := range names {
		id := "/" + name
		roots = append(roots, rootEntry{location: location{Name: name, Path: id}, Cover: "/api/cover" + encodeID(id)})
	}
	writeJSON(w, http.StatusOK, struct {
		Roots []rootEntry `json:"roots"`
	}{Roots: roots})
}

func (api libraryAPI) serveEntries(w http.ResponseWriter, id string) {
	items, err := api.Entries(id)
	if err != nil {
		bookError(w, err)
		return
	}
	var breadcrumbs []location
	var prefix string
	for name := range strings.SplitSeq(id[1:], "/") {
		prefix += "/" + name
		breadcrumbs = append(breadcrumbs, location{Name: name, Path: prefix})
	}
	entries := make([]shelfEntry, 0, len(items))
	for _, item := range items {
		entry := shelfEntry{location: location{Name: item.Name, Path: item.Path}, Kind: item.Kind}
		if item.Kind != library.Folder {
			entry.PageCount = new(item.PageCount)
		}
		if item.Unreadable {
			entry.Error = "unreadable"
		} else {
			entry.Cover = new("/api/cover" + encodeID(item.Path))
		}
		entries = append(entries, entry)
	}
	writeJSON(w, http.StatusOK, struct {
		Path        string       `json:"path"`
		Breadcrumbs []location   `json:"breadcrumbs"`
		Entries     []shelfEntry `json:"entries"`
	}{Path: id, Breadcrumbs: breadcrumbs, Entries: entries})
}

func serveBook(w http.ResponseWriter, id string, book *library.Book, direct bool) {
	pages := make([]bookPage, 0, len(book.Pages))
	base := encodeID(id) + "/"
	query := ""
	if direct {
		query = "?images=direct"
	}
	for i, page := range book.Pages {
		suffix := base + strconv.Itoa(i) + query
		item := bookPage{Index: i, Kind: page.Kind(), Name: page.Name, Thumb: "/api/thumbs" + suffix}
		if cfg, err := pageDimensions(page); err == nil {
			item.Width, item.Height = cfg.Width, cfg.Height
			item.Image = "/api/pages" + suffix
		} else if page.Video != nil {
			item.Width, item.Height = 16, 9
			item.Image = item.Thumb
		} else {
			item.Kind = "unreadable"
		}
		if page.Video != nil {
			item.Video = "/api/videos" + suffix
		}
		pages = append(pages, item)
	}
	writeJSON(w, http.StatusOK, struct {
		Path  string     `json:"path"`
		Title string     `json:"title"`
		Pages []bookPage `json:"pages"`
	}{Path: id, Title: path.Base(id), Pages: pages})
}

func pageDimensions(page library.Page) (image.Config, error) {
	source, err := page.OpenImage()
	if err != nil {
		return image.Config{}, err
	}
	defer source.Close()
	cfg, _, err := image.DecodeConfig(source)
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 {
		return image.Config{}, library.ErrUnreadable
	}
	return cfg, nil
}

func servePage(w http.ResponseWriter, r *http.Request, id string, index int, page library.Page) {
	source, err := page.OpenImage()
	if err != nil {
		bookError(w, err)
		return
	}
	defer source.Close()

	content, ok := source.ReadCloser.(io.ReadSeeker)
	if !ok {
		body, err := io.ReadAll(source)
		if err != nil {
			bookError(w, library.ErrUnreadable)
			return
		}
		content = bytes.NewReader(body)
	}
	_, format, err := image.DecodeConfig(content)
	if err != nil {
		bookError(w, library.ErrUnreadable)
		return
	}
	if _, err := content.Seek(0, io.SeekStart); err != nil {
		bookError(w, library.ErrUnreadable)
		return
	}
	stamp := fmt.Sprintf("%q %d %q %d %d", id, index, page.Name, source.ModTime.UnixNano(), source.SourceSize)
	w.Header().Set("ETag", fmt.Sprintf(`"%x"`, sha256.Sum256([]byte(stamp))))
	w.Header().Set("Content-Type", "image/"+format)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, page.Name, source.ModTime, content)
}

func serveVideo(w http.ResponseWriter, r *http.Request, video *library.Video) {
	if video == nil {
		apiError(w, http.StatusNotFound, "not_found")
		return
	}
	file, info, err := video.Open()
	if err != nil {
		bookError(w, err)
		return
	}
	defer file.Close()
	stamp := fmt.Sprintf("%q %d %d", file.Name(), info.ModTime().UnixNano(), info.Size())
	w.Header().Set("ETag", fmt.Sprintf(`"%x"`, sha256.Sum256([]byte(stamp))))
	w.Header().Set("Content-Type", video.ContentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("inline", map[string]string{"filename": video.Name}))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, video.Name, info.ModTime(), file)
}

func decodeID(tail string) (string, bool) {
	segments := strings.Split(tail, "/")
	for i, encoded := range segments {
		segment, err := url.PathUnescape(encoded)
		if err != nil || segment == "" || strings.Contains(segment, "/") {
			return "", false
		}
		segments[i] = segment
	}
	return "/" + strings.Join(segments, "/"), true
}

var componentEscapes = strings.NewReplacer("+", "%20", "%21", "!", "%27", "'", "%28", "(", "%29", ")", "%2A", "*")

func encodeID(id string) string {
	parts := strings.Split(id, "/")
	for i, part := range parts {
		parts[i] = componentEscapes.Replace(url.QueryEscape(part))
	}
	return strings.Join(parts, "/")
}

func bookError(w http.ResponseWriter, err error) {
	if errors.Is(err, library.ErrUnreadable) {
		apiError(w, http.StatusUnprocessableEntity, "unreadable")
		return
	}
	apiError(w, http.StatusNotFound, "not_found")
}

func apiError(w http.ResponseWriter, status int, code string) {
	writeJSON(w, status, struct {
		Error string `json:"error"`
	}{Error: code})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body)
}
