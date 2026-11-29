package reading

import (
	"context"
	"database/sql"
	"errors"
	"net/url"
	"path/filepath"
	"testing"
	"time"

	"modernc.org/sqlite"
)

func TestBusyTimeoutAppliesToReplacementConnectionsWithoutWAL(t *testing.T) {
	store, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	for range 2 {
		var timeout int
		if err := store.db.QueryRow("PRAGMA busy_timeout").Scan(&timeout); err != nil {
			t.Fatal(err)
		}
		if timeout != 5000 {
			t.Fatalf("busy_timeout = %d, want 5000 milliseconds", timeout)
		}
		var mode string
		if err := store.db.QueryRow("PRAGMA journal_mode").Scan(&mode); err != nil {
			t.Fatal(err)
		}
		if mode != "delete" {
			t.Fatalf("journal_mode = %q, want delete", mode)
		}
		// Discard the idle connection, then test the newly opened one too.
		store.db.SetMaxIdleConns(0)
	}
}

func TestWritesWaitForShortBackupReadLock(t *testing.T) {
	for _, operation := range []string{"position", "settings"} {
		t.Run(operation, func(t *testing.T) {
			store, unlock := backupReadLock(t)
			result := make(chan error, 1)
			go func() {
				if operation == "position" {
					result <- store.PutPosition(context.Background(), "/Samples/Book", 2)
				} else {
					_, err := store.Update(context.Background(), Target{Path: "/Samples/Book"}, true,
						Patch{Direction: Change[Direction]{Set: true, Value: new(RTL)}})
					result <- err
				}
			}()
			select {
			case err := <-result:
				unlock()
				t.Fatalf("write returned before the read lock was released: %v", err)
			case <-time.After(150 * time.Millisecond):
			}
			unlock()
			select {
			case err := <-result:
				if err != nil {
					t.Fatal(err)
				}
			case <-time.After(10 * time.Second):
				t.Fatal("write did not finish after releasing the read lock")
			}
			state, err := store.Get(context.Background(), Target{Path: "/Samples/Book"}, true)
			if err != nil {
				t.Fatal(err)
			}
			if operation == "position" && (state.Position == nil || state.Position.Page != 2) {
				t.Fatalf("position was not committed: %+v", state)
			}
			if operation == "settings" && state.Effective.Direction != RTL {
				t.Fatalf("settings were not committed: %+v", state)
			}
		})
	}
}

func TestLongBackupReadLockReturnsBusyWithinBound(t *testing.T) {
	store, unlock := backupReadLock(t)
	defer unlock()
	start := time.Now()
	result := make(chan error, 1)
	go func() { result <- store.PutPosition(context.Background(), "/Samples/Book", 2) }()
	select {
	case err := <-result:
		var sqliteErr *sqlite.Error
		if !errors.As(err, &sqliteErr) || sqliteErr.Code() != 5 { // SQLITE_BUSY
			t.Fatalf("write error = %v, want SQLITE_BUSY", err)
		}
		if elapsed := time.Since(start); elapsed < 4*time.Second {
			t.Fatalf("write failed too early: %v", elapsed)
		}
	case <-time.After(15 * time.Second):
		t.Fatal("write waited beyond the finite busy timeout")
	}
	unlock()
	if err := store.PutPosition(context.Background(), "/Samples/Book", 1); err != nil {
		t.Fatalf("write after releasing the lock: %v", err)
	}
}

// A separate read-only SQLite connection models the shared lock taken by an
// online backup, without needing Node.js in the Go unit tests.
func backupReadLock(t *testing.T) (*Store, func()) {
	t.Helper()
	dir := t.TempDir()
	store, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	dsn := url.URL{Scheme: "file", Path: filepath.ToSlash(filepath.Join(dir, "reading.sqlite")), RawQuery: "mode=ro"}
	reader, err := sql.Open("sqlite", dsn.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { reader.Close() })
	tx, err := reader.Begin()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { tx.Rollback() })
	var count int
	if err := tx.QueryRow("SELECT count(*) FROM reading_positions").Scan(&count); err != nil {
		t.Fatal(err)
	}
	return store, func() { tx.Rollback() }
}
