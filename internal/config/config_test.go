package config_test

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/yuanying/hshelf/internal/config"
)

func TestParseRejectsDuplicateRootNames(t *testing.T) {
	path := t.TempDir()
	_, err := config.Parse([]string{"--root", "Comics=" + path, "--root", "Comics=" + path}, func(string) string { return "" }, io.Discard)
	if err == nil || !strings.Contains(err.Error(), `duplicate root name "Comics"`) {
		t.Fatalf("expected a duplicate root error, got %v", err)
	}
}

func TestParseRejectsAFileAsARoot(t *testing.T) {
	path := filepath.Join(t.TempDir(), "comic.cbz")
	if err := os.WriteFile(path, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	_, err := config.Parse([]string{"--root", "Comics=" + path}, func(string) string { return "" }, io.Discard)
	if err == nil || !strings.Contains(err.Error(), "not a directory") {
		t.Fatalf("expected a directory error, got %v", err)
	}
}

func TestParseReadsMultipleRootsFromTheEnvironment(t *testing.T) {
	dir := t.TempDir()
	value, err := json.Marshal([]string{"Comics=" + dir, "Gallery=" + dir})
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("HSHELF_ROOTS", string(value))
	cfg, err := config.Parse(nil, os.Getenv, io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.Roots) != 2 || cfg.Roots[0].Name != "Comics" || cfg.Roots[1].Name != "Gallery" {
		t.Fatalf("roots from HSHELF_ROOTS = %+v", cfg.Roots)
	}
}

func TestRootFlagsReplaceRootsFromTheEnvironment(t *testing.T) {
	t.Setenv("HSHELF_ROOTS", "obsolete values")
	dir := t.TempDir()
	cfg, err := config.Parse([]string{"--root", "Comics=" + dir}, os.Getenv, io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.Roots) != 1 || cfg.Roots[0].Name != "Comics" || cfg.Roots[0].Path != dir {
		t.Fatalf("roots from --root = %+v", cfg.Roots)
	}
}
