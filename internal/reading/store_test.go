package reading_test

import (
	"database/sql"
	"net/url"
	"path/filepath"
	"testing"
	"time"

	"github.com/yuanying/hshelf/internal/reading"
)

func TestStoreUpdateWaitsForConcurrentReader(t *testing.T) {
	ctx := t.Context()
	dir := t.TempDir()
	store, err := reading.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	dsn := url.URL{Scheme: "file", Path: filepath.ToSlash(filepath.Join(dir, "reading.sqlite")), RawQuery: "mode=ro"}
	reader, err := sql.Open("sqlite", dsn.String())
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	tx, err := reader.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	var tables int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM sqlite_schema").Scan(&tables); err != nil {
		t.Fatal(err)
	}

	target := reading.Target{Path: "/Comics"}
	patch := reading.Patch{Direction: reading.Change[reading.Direction]{Set: true, Value: new(reading.RTL)}}
	released := make(chan error, 1)
	time.AfterFunc(25*time.Millisecond, func() { released <- tx.Rollback() })
	_, updateErr := store.Update(ctx, target, false, patch)
	if err := <-released; err != nil {
		t.Fatal(err)
	}
	if updateErr != nil {
		t.Fatalf("update during read transaction: %v", updateErr)
	}

	state, err := store.Get(ctx, target, false)
	if err != nil {
		t.Fatal(err)
	}
	if state.Effective.Direction != reading.RTL {
		t.Errorf("saved direction = %q, want %q", state.Effective.Direction, reading.RTL)
	}
}
