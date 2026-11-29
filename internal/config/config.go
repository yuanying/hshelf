package config

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
)

type Root struct {
	Name string
	Path string
}

type Config struct {
	Roots  []Root
	Cache  string
	Data   string
	Listen string
	FFmpeg string
}

func Parse(args []string, getenv func(string) string, output io.Writer) (Config, error) {
	cfg := Config{}
	flags := flag.NewFlagSet("hshelf", flag.ContinueOnError)
	flags.SetOutput(output)

	var roots []string
	flags.Func("root", "library root as Name=Path (repeat to add roots)", func(value string) error {
		roots = append(roots, value)
		return nil
	})
	flags.StringVar(&cfg.Cache, "cache", fallback(getenv("HSHELF_CACHE"), "./cache"), "cache directory")
	flags.StringVar(&cfg.Data, "data", fallback(getenv("HSHELF_DATA"), "./data"), "data directory")
	flags.StringVar(&cfg.Listen, "listen", fallback(getenv("HSHELF_LISTEN"), "127.0.0.1:9292"), "TCP listen address")
	flags.StringVar(&cfg.FFmpeg, "ffmpeg", fallback(getenv("HSHELF_FFMPEG"), "ffmpeg"), "ffmpeg executable for video previews")
	if err := flags.Parse(args); err != nil {
		return Config{}, err
	}
	if flags.NArg() != 0 {
		return Config{}, fmt.Errorf("unexpected argument %q", flags.Arg(0))
	}
	if cfg.Listen == "" {
		return Config{}, fmt.Errorf("listen address must not be empty")
	}
	for _, dir := range []struct{ flag, path string }{{"cache", cfg.Cache}, {"data", cfg.Data}} {
		if dir.path == "" {
			return Config{}, fmt.Errorf("%s directory must not be empty", dir.flag)
		}
		info, err := os.Stat(dir.path)
		switch {
		case err == nil && !info.IsDir():
			return Config{}, fmt.Errorf("%s path %q is not a directory", dir.flag, dir.path)
		case err != nil && !os.IsNotExist(err):
			return Config{}, fmt.Errorf("%s directory: %w", dir.flag, err)
		}
	}
	if value := getenv("HSHELF_ROOTS"); len(roots) == 0 && value != "" {
		if err := json.Unmarshal([]byte(value), &roots); err != nil || roots == nil {
			return Config{}, fmt.Errorf("HSHELF_ROOTS must be a JSON array of Name=Path strings")
		}
	}

	names := make(map[string]bool, len(roots))
	for _, root := range roots {
		name, path, ok := strings.Cut(root, "=")
		if !ok || path == "" || strings.TrimSpace(name) == "" || name == "." || name == ".." || strings.ContainsAny(name, `/\`) {
			return Config{}, fmt.Errorf("invalid root %q: use Name=Path with a name that is one path segment", root)
		}
		if names[name] {
			return Config{}, fmt.Errorf("duplicate root name %q", name)
		}
		info, err := os.Stat(path)
		if err != nil {
			return Config{}, fmt.Errorf("root %q: %w", name, err)
		}
		if !info.IsDir() {
			return Config{}, fmt.Errorf("root %q: %q is not a directory", name, path)
		}
		names[name] = true
		cfg.Roots = append(cfg.Roots, Root{Name: name, Path: path})
	}
	return cfg, nil
}

func fallback(value, defaultValue string) string {
	if value == "" {
		return defaultValue
	}
	return value
}
