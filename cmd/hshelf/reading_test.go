package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yuanying/hshelf/internal/config"
	"github.com/yuanying/hshelf/internal/reading"
	"github.com/yuanying/hshelf/web"
)

func TestReadingPutReturnsCommittedSettingsAndLeavesOmittedKeysAlone(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Series/note.txt", nil)
	h, _ := readingHandler(t, root, t.TempDir())
	putJSON(t, h, "/api/reading/Comics", `{"direction":"rtl"}`, http.StatusOK)
	url := "/api/reading/Comics/Series"
	putJSON(t, h, url, `{"direction":"ltr","coverAlone":false}`, http.StatusOK)

	want := `{
		"effective":{"direction":"rtl","coverAlone":false},
		"source":{"direction":"/Comics","coverAlone":"/Comics/Series"},
		"own":{"direction":null,"coverAlone":false},
		"position":null
	}`
	assertJSON(t, putJSON(t, h, url, `{"direction":null}`, http.StatusOK), http.StatusOK, want)
	assertJSON(t, get(t, h, url, nil), http.StatusOK, want)
}

func TestReadingAndLatestPositionSurviveReopeningDatabase(t *testing.T) {
	root, data := t.TempDir(), filepath.Join(t.TempDir(), "state")
	writeFile(t, root, "Series #1/p1.png", pngPage(t))
	writeFile(t, root, "Series #1/p2.png", pngPage(t))
	writeFile(t, root, "Series #1/child/note.txt", nil)
	h, store := readingHandler(t, root, data)
	putJSON(t, h, "/api/reading/Comics", `{"direction":"rtl"}`, http.StatusOK)
	positionURL := "/api/position/Comics/Series%20%231"
	putJSON(t, h, positionURL, `{"page":0}`, http.StatusNoContent)
	putJSON(t, h, positionURL, `{"page":1}`, http.StatusNoContent)
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}

	h, _ = readingHandler(t, root, data)
	w := get(t, h, "/api/reading/Comics/Series%20%231?images=direct", nil)
	var got struct {
		Position *struct {
			Page      int
			UpdatedAt time.Time
		}
	}
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil || got.Position == nil || got.Position.UpdatedAt.IsZero() {
		t.Fatalf("GET reading = %d %s, want a saved position and timestamp", w.Code, w.Body)
	}
	stamp, err := json.Marshal(got.Position.UpdatedAt)
	if err != nil {
		t.Fatal(err)
	}
	assertJSON(t, w, http.StatusOK, `{
		"effective":{"direction":"rtl","coverAlone":true},
		"source":{"direction":"/Comics","coverAlone":null},
		"own":{"direction":null,"coverAlone":null},
		"position":{"page":1,"updatedAt":`+string(stamp)+`}
	}`)
}

func TestDirectBookOverrideDoesNotApplyToChildBooks(t *testing.T) {
	root := t.TempDir()
	page := pngPage(t)
	writeFile(t, root, "Mixed/p1.png", page)
	writeFile(t, root, "Mixed/Child/p1.png", page)
	h, _ := readingHandler(t, root, t.TempDir())
	assertJSON(t, putJSON(t, h, "/api/reading/Comics/Mixed?images=direct", `{"direction":"rtl"}`, http.StatusOK), http.StatusOK, `{
		"effective":{"direction":"rtl","coverAlone":true},
		"source":{"direction":"/Comics/Mixed","coverAlone":null},
		"own":{"direction":"rtl","coverAlone":null},
		"position":null
	}`)
	assertJSON(t, get(t, h, "/api/reading/Comics/Mixed/Child", nil), http.StatusOK, `{
		"effective":{"direction":"ltr","coverAlone":true},
		"source":{"direction":null,"coverAlone":null},
		"own":{"direction":null,"coverAlone":null},
		"position":null
	}`)
}

func TestDirectBookInheritsItsFoldersSettings(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "Mixed/p1.png", pngPage(t))
	writeFile(t, root, "Mixed/Child/note.txt", nil)
	h, _ := readingHandler(t, root, t.TempDir())
	url := "/api/reading/Comics/Mixed"
	putJSON(t, h, url, `{"direction":"rtl","coverAlone":false}`, http.StatusOK)
	assertJSON(t, get(t, h, url+"?images=direct", nil), http.StatusOK, `{
		"effective":{"direction":"rtl","coverAlone":false},
		"source":{"direction":"/Comics/Mixed","coverAlone":"/Comics/Mixed"},
		"own":{"direction":null,"coverAlone":null},
		"position":null
	}`)
}

func TestReadingRoutesResolveLibraryPathsBeforeStoringState(t *testing.T) {
	base := t.TempDir()
	root := filepath.Join(base, "library")
	writeFile(t, root, "Shelf/note.txt", nil)
	writeFile(t, base, "outside/p1.png", pngPage(t))
	h, _ := readingHandler(t, root, t.TempDir())

	assertJSON(t, get(t, h, "/api/reading/Comics/%2e%2e/outside", nil), http.StatusNotFound, `{"error":"not_found"}`)
	assertJSON(t, putJSON(t, h, "/api/reading/Comics/Missing", `{}`, http.StatusNotFound), http.StatusNotFound, `{"error":"not_found"}`)
	assertJSON(t, putJSON(t, h, "/api/position/Comics/Shelf", `{"page":0}`, http.StatusNotFound), http.StatusNotFound, `{"error":"not_found"}`)
}

func TestReadingRejectsInvalidPatchWithoutChangingSettings(t *testing.T) {
	h, _ := readingHandler(t, t.TempDir(), t.TempDir())
	url := "/api/reading/Comics"
	for _, body := range []string{
		`{"direction":"right"}`, `{"direction":"rtl","coverAlone":"false"}`,
		`{"direction":"rtl"} {}`, `null`,
	} {
		putJSON(t, h, url, body, http.StatusBadRequest)
	}
	assertJSON(t, get(t, h, url, nil), http.StatusOK, `{
		"effective":{"direction":"ltr","coverAlone":true},
		"source":{"direction":null,"coverAlone":null},
		"own":{"direction":null,"coverAlone":null},
		"position":null
	}`)
}

func TestPositionRejectsInvalidPageNumbers(t *testing.T) {
	root := t.TempDir()
	writeZIP(t, root, "Book.cbz", []string{"p1.png"}, pngPage(t))
	h, _ := readingHandler(t, root, t.TempDir())
	for _, body := range []string{`{}`, `{"page":null}`, `{"page":-1}`, `{"page":0.5}`, `{"page":1}`} {
		putJSON(t, h, "/api/position/Comics/Book.cbz", body, http.StatusBadRequest)
	}
}

func readingHandler(t *testing.T, root, data string) (http.Handler, *reading.Store) {
	t.Helper()
	store, err := reading.Open(data)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	return newHandler(web.Dist, config.Config{Roots: []config.Root{{Name: "Comics", Path: root}}}, store), store
}

func putJSON(t *testing.T, h http.Handler, url, body string, wantStatus int) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(http.MethodPut, url, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != wantStatus {
		t.Fatalf("PUT %s %s = %d %s, want %d", url, body, w.Code, w.Body, wantStatus)
	}
	return w
}
