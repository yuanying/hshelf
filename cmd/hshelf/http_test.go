package main

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/yuanying/hshelf/internal/config"
	"github.com/yuanying/hshelf/web"
)

func TestHealthzReportsReadiness(t *testing.T) {
	w := httptest.NewRecorder()
	newHandler(web.Dist, config.Config{}, nil).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if w.Code != http.StatusOK || w.Body.String() != "ok" {
		t.Fatalf("GET /healthz = %d %q, want 200 ok", w.Code, w.Body.String())
	}
}

func TestDeepLinkReturnsTheEmbeddedSPA(t *testing.T) {
	w := httptest.NewRecorder()
	newHandler(web.Dist, config.Config{}, nil).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/comics/blue-hour", nil))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `<div id="app"></div>`) {
		t.Fatalf("deep link = %d %q, want the SPA", w.Code, w.Body.String())
	}
}

func TestViteBundleIsServedAsJavaScript(t *testing.T) {
	handler := newHandler(web.Dist, config.Config{}, nil)
	page := httptest.NewRecorder()
	handler.ServeHTTP(page, httptest.NewRequest(http.MethodGet, "/", nil))
	script := regexp.MustCompile(`<script[^>]+src="([^"]+)"`).FindStringSubmatch(page.Body.String())
	if len(script) == 0 {
		t.Fatal("SPA does not reference a script")
	}
	url := script[1]
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))
	if w.Code != http.StatusOK || !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
		t.Fatalf("GET %s = %d %q, want JavaScript", url, w.Code, w.Header().Get("Content-Type"))
	}
}

func TestUnknownAPIPathDoesNotReturnTheSPA(t *testing.T) {
	w := httptest.NewRecorder()
	newHandler(web.Dist, config.Config{}, nil).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/unknown", nil))
	if w.Code != http.StatusNotFound || !strings.Contains(w.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("GET /api/unknown = %d %q, want a JSON 404", w.Code, w.Header().Get("Content-Type"))
	}
}
