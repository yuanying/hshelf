package main

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"

	"github.com/yuanying/hshelf/internal/library"
	"github.com/yuanying/hshelf/internal/reading"
)

func (api libraryAPI) serveReading(w http.ResponseWriter, r *http.Request, id string) {
	switch r.Method {
	case http.MethodGet, http.MethodHead, http.MethodPut:
	default:
		w.Header().Set("Allow", "GET, HEAD, PUT")
		apiError(w, http.StatusMethodNotAllowed, "method_not_allowed")
		return
	}
	kind, pages, err := api.Inspect(id)
	if err != nil && !errors.Is(err, library.ErrUnreadable) {
		bookError(w, err)
		return
	}
	target := reading.Target{Path: id, DirectImages: r.URL.Query().Get("images") == "direct"}
	if target.DirectImages && kind != library.BookFolder && kind != library.FolderImages {
		apiError(w, http.StatusNotFound, "not_found")
		return
	}
	isBook := pages > 0 && (target.DirectImages || kind != library.FolderImages)
	ctx := r.Context()
	var state reading.State
	if r.Method == http.MethodPut {
		patch, ok := readingPatch(w, r)
		if !ok {
			apiError(w, http.StatusBadRequest, "invalid_body")
			return
		}
		state, err = api.reading.Update(ctx, target, isBook, patch)
	} else {
		state, err = api.reading.Get(ctx, target, isBook)
	}
	if err != nil {
		readingError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, state)
}

func (api libraryAPI) servePosition(w http.ResponseWriter, r *http.Request, id string) {
	if r.Method != http.MethodPut {
		w.Header().Set("Allow", "PUT")
		apiError(w, http.StatusMethodNotAllowed, "method_not_allowed")
		return
	}
	_, pages, err := api.Inspect(id)
	if err != nil {
		bookError(w, err)
		return
	}
	if pages == 0 {
		apiError(w, http.StatusNotFound, "not_found")
		return
	}
	var body struct {
		Page *int `json:"page"`
	}
	if !decodeBody(w, r, &body) || body.Page == nil || *body.Page < 0 || *body.Page >= pages {
		apiError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	if err := api.reading.PutPosition(r.Context(), id, *body.Page); err != nil {
		readingError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func readingPatch(w http.ResponseWriter, r *http.Request) (reading.Patch, bool) {
	var fields map[string]json.RawMessage
	var patch reading.Patch
	if !decodeBody(w, r, &fields) || fields == nil {
		return patch, false
	}
	for key, raw := range fields {
		switch key {
		case "direction":
			patch.Direction.Set = true
			if err := json.Unmarshal(raw, &patch.Direction.Value); err != nil {
				return patch, false
			}
			if value := patch.Direction.Value; value != nil && *value != reading.LTR && *value != reading.RTL {
				return patch, false
			}
		case "coverAlone":
			patch.CoverAlone.Set = true
			if err := json.Unmarshal(raw, &patch.CoverAlone.Value); err != nil {
				return patch, false
			}
		default:
			return patch, false
		}
	}
	return patch, true
}

func decodeBody(w http.ResponseWriter, r *http.Request, body any) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(body); err != nil {
		return false
	}
	return decoder.Decode(new(json.RawMessage)) == io.EOF
}

func readingError(w http.ResponseWriter, err error) {
	log.Printf("reading database: %v", err)
	apiError(w, http.StatusInternalServerError, "internal_error")
}
