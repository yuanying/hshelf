package main

import (
	"io"
	"io/fs"
	"net/http"
	"strings"
)

func newHandler(dist fs.FS) http.Handler {
	static := http.FileServerFS(dist)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		io.WriteString(w, "ok")
	})
	apiNotFound := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound)
		io.WriteString(w, `{"error":"not_found"}`)
	}
	mux.HandleFunc("/api", apiNotFound)
	mux.HandleFunc("/api/", apiNotFound)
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
	return mux
}
