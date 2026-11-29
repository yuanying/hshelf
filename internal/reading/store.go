package reading

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

type Position struct {
	Page      int       `json:"page"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type State struct {
	Effective Settings  `json:"effective"`
	Source    Sources   `json:"source"`
	Own       Overrides `json:"own"`
	Position  *Position `json:"position"`
}

type Store struct {
	db *sql.DB
}

func Open(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0750); err != nil {
		return nil, err
	}
	filename, err := filepath.Abs(filepath.Join(dir, "reading.sqlite"))
	if err != nil {
		return nil, err
	}
	dsn := url.URL{Scheme: "file", Path: filepath.ToSlash(filename)}
	db, err := sql.Open("sqlite", dsn.String())
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if err := migrate(db); err != nil {
		db.Close()
		return nil, fmt.Errorf("migrate reading database: %w", err)
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error {
	return s.db.Close()
}

func migrate(db *sql.DB) error {
	ctx := context.Background()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var version int
	if err := tx.QueryRowContext(ctx, "PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	switch version {
	case 0:
		_, err = tx.ExecContext(ctx, `
			CREATE TABLE reading_positions (
				path TEXT PRIMARY KEY NOT NULL,
				page INTEGER NOT NULL CHECK (page >= 0),
				updated_at INTEGER NOT NULL
			)
		`)
	case 1:
		_, err = tx.ExecContext(ctx, `ALTER TABLE reading_settings RENAME TO reading_settings_v1`)
	case 2:
		return tx.Commit()
	default:
		return fmt.Errorf("unsupported schema version %d", version)
	}
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		CREATE TABLE reading_settings (
			path TEXT NOT NULL,
			direct_images INTEGER NOT NULL CHECK (direct_images IN (0, 1)),
			direction TEXT CHECK (direction IN ('ltr', 'rtl')),
			cover_alone INTEGER CHECK (cover_alone IN (0, 1)),
			PRIMARY KEY (path, direct_images)
		)
	`); err != nil {
		return err
	}
	if version == 1 {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO reading_settings (path, direct_images, direction, cover_alone)
			SELECT path, 0, direction, cover_alone FROM reading_settings_v1;
			DROP TABLE reading_settings_v1;
		`); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, `PRAGMA user_version = 2`); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) Get(ctx context.Context, target Target, isBook bool) (State, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return State{}, err
	}
	defer tx.Rollback()
	return readState(ctx, tx, target, isBook)
}

func (s *Store) Update(ctx context.Context, target Target, isBook bool, patch Patch) (State, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return State{}, err
	}
	defer tx.Rollback()
	if patch.Direction.Set || patch.CoverAlone.Set {
		_, err = tx.ExecContext(ctx, `
			INSERT INTO reading_settings (path, direct_images, direction, cover_alone) VALUES (?, ?, ?, ?)
			ON CONFLICT(path, direct_images) DO UPDATE SET
				direction = CASE WHEN ? THEN excluded.direction ELSE reading_settings.direction END,
				cover_alone = CASE WHEN ? THEN excluded.cover_alone ELSE reading_settings.cover_alone END
		`, target.Path, target.DirectImages, patch.Direction.Value, patch.CoverAlone.Value, patch.Direction.Set, patch.CoverAlone.Set)
		if err != nil {
			return State{}, err
		}
	}
	state, err := readState(ctx, tx, target, isBook)
	if err != nil {
		return State{}, err
	}
	if err := tx.Commit(); err != nil {
		return State{}, err
	}
	return state, nil
}

func (s *Store) PutPosition(ctx context.Context, id string, page int) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO reading_positions (path, page, updated_at) VALUES (?, ?, ?)
		ON CONFLICT(path) DO UPDATE SET page = excluded.page, updated_at = excluded.updated_at
	`, id, page, time.Now().UnixNano())
	return err
}

func readState(ctx context.Context, tx *sql.Tx, target Target, isBook bool) (State, error) {
	var paths []any
	for ancestor := range ancestors(target) {
		if !ancestor.DirectImages {
			paths = append(paths, ancestor.Path)
		}
	}
	bindings := strings.Repeat("?,", len(paths)-1) + "?"
	rows, err := tx.QueryContext(ctx, `
		SELECT path, direct_images, direction, cover_alone FROM reading_settings
		WHERE path IN (`+bindings+`) AND (direct_images = 0 OR (path = ? AND direct_images = ?))
	`, append(paths, target.Path, target.DirectImages)...)
	if err != nil {
		return State{}, err
	}
	defer rows.Close()
	values := make(map[Target]Overrides)
	for rows.Next() {
		var key Target
		var own Overrides
		if err := rows.Scan(&key.Path, &key.DirectImages, &own.Direction, &own.CoverAlone); err != nil {
			return State{}, err
		}
		values[key] = own
	}
	if err := rows.Err(); err != nil {
		return State{}, err
	}

	effective, source := Resolve(target, values)
	state := State{Effective: effective, Source: source, Own: values[target]}
	if isBook {
		var page int
		var updatedAt int64
		err := tx.QueryRowContext(ctx, "SELECT page, updated_at FROM reading_positions WHERE path = ?", target.Path).Scan(&page, &updatedAt)
		if err == nil {
			state.Position = &Position{Page: page, UpdatedAt: time.Unix(0, updatedAt).UTC()}
		} else if !errors.Is(err, sql.ErrNoRows) {
			return State{}, err
		}
	}
	return state, nil
}
