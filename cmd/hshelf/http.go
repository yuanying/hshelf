package main

import (
	"io"
	"io/fs"
	"net/http"
	"strings"

	"github.com/yuanying/hshelf/internal/config"
	"github.com/yuanying/hshelf/internal/library"
	"github.com/yuanying/hshelf/internal/reading"
)

func newHandler(dist fs.FS, cfg config.Config, state *reading.Store) http.Handler {
	static := http.FileServerFS(dist)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		io.WriteString(w, "ok")
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name := "/_ui/dist/"
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			name = "/_ui/dist" + r.URL.Path
		}
		req := r.Clone(r.Context())
		req.URL.Path = name
		static.ServeHTTP(w, req)
	})
	api := libraryAPI{
		Library:  library.New(cfg.Roots),
		previews: newPreviewCache(cfg.Cache, cfg.FFmpeg),
		reading:  state,
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			api.ServeHTTP(w, r)
			return
		}
		mux.ServeHTTP(w, r)
	})
}
