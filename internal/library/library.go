package library

import (
	"errors"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/yuanying/hshelf/internal/config"
)

var ErrUnreadable = errors.New("unreadable book or page")

type Kind string

const (
	Folder       Kind = "folder"
	BookFolder   Kind = "book-folder"
	Archive      Kind = "archive"
	FolderImages Kind = "folder-images"
)

type Entry struct {
	Kind       Kind
	Name, Path string
	PageCount  int
	Unreadable bool
}

type Library struct {
	roots []config.Root
}

func New(roots []config.Root) Library {
	return Library{roots: slices.Clone(roots)}
}

func (l Library) RootNames() []string {
	names := make([]string, 0, len(l.roots))
	for _, root := range l.roots {
		names = append(names, root.Name)
	}
	return names
}

func (l Library) Entries(id string) ([]Entry, error) {
	root, rel, err := l.openRoot(id)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	contents, err := scan(root, rel)
	if err != nil {
		return nil, fs.ErrNotExist
	}

	entries := make([]Entry, 0, len(contents.folders)+len(contents.archives)+1)
	if len(contents.images) > 0 {
		entries = append(entries, Entry{Kind: FolderImages, Name: "このフォルダの画像", Path: id, PageCount: len(contents.images)})
	}
	childrenStart := len(entries)
	for _, name := range contents.folders {
		entry := Entry{Kind: Folder, Name: name, Path: id + "/" + name}
		child, err := scan(root, path.Join(rel, name))
		if err == nil && child.kind() == BookFolder {
			entry.Kind = BookFolder
			entry.PageCount = len(child.images)
		}
		entries = append(entries, entry)
	}
	for _, name := range contents.archives {
		entry := Entry{Kind: Archive, Name: name, Path: id + "/" + name}
		book, err := openArchive(root, path.Join(rel, name))
		if err == nil {
			entry.PageCount = len(book.Pages)
			book.Close()
		} else {
			entry.Unreadable = true
		}
		entries = append(entries, entry)
	}
	slices.SortFunc(entries[childrenStart:], func(a, b Entry) int {
		if (a.Kind == Folder) != (b.Kind == Folder) {
			if a.Kind == Folder {
				return -1
			}
			return 1
		}
		return naturalCompare(a.Name, b.Name)
	})
	return entries, nil
}

// PageCount returns zero for a folder without direct images.
func (l Library) PageCount(id string) (int, error) {
	root, rel, err := l.openRoot(id)
	if err != nil {
		return 0, err
	}
	defer root.Close()
	info, err := root.Stat(filepath.FromSlash(rel))
	if err != nil {
		return 0, fs.ErrNotExist
	}
	if info.IsDir() {
		contents, err := scan(root, rel)
		if err != nil {
			return 0, fs.ErrNotExist
		}
		return len(contents.images), nil
	}
	if !info.Mode().IsRegular() || !isArchive(rel) {
		return 0, fs.ErrNotExist
	}
	book, err := openArchive(root, rel)
	if err != nil {
		return 0, err
	}
	defer book.Close()
	return len(book.Pages), nil
}

type Book struct {
	Pages []Page
	close func() error
}

func (b *Book) Close() error {
	return b.close()
}

type Page struct {
	Name string
	open func() (*PageSource, error)
}

func (p Page) Open() (*PageSource, error) {
	return p.open()
}

type PageSource struct {
	io.ReadCloser
	SourcePath string
	ModTime    time.Time
	SourceSize int64
}

func (l Library) OpenBook(id string, direct bool) (*Book, error) {
	root, rel, err := l.openRoot(id)
	if err != nil {
		return nil, err
	}
	info, err := root.Stat(filepath.FromSlash(rel))
	if err != nil {
		root.Close()
		return nil, fs.ErrNotExist
	}
	if !info.IsDir() {
		defer root.Close()
		if !info.Mode().IsRegular() || !isArchive(rel) {
			return nil, fs.ErrNotExist
		}
		return openArchive(root, rel)
	}

	contents, err := scan(root, rel)
	kind := contents.kind()
	if err != nil || kind == Folder || (kind == FolderImages && !direct) {
		root.Close()
		return nil, fs.ErrNotExist
	}
	slices.SortFunc(contents.images, naturalCompare)
	book := &Book{Pages: make([]Page, 0, len(contents.images)), close: root.Close}
	for _, name := range contents.images {
		book.Pages = append(book.Pages, Page{Name: name, open: func() (*PageSource, error) {
			file, info, err := openRegular(root, path.Join(rel, name))
			if err != nil {
				return nil, err
			}
			return &PageSource{ReadCloser: file, SourcePath: file.Name(), ModTime: info.ModTime(), SourceSize: info.Size()}, nil
		}})
	}
	return book, nil
}

func (l Library) openRoot(id string) (*os.Root, string, error) {
	if !strings.HasPrefix(id, "/") {
		return nil, "", fs.ErrNotExist
	}
	name, rel, hasRelative := strings.Cut(id[1:], "/")
	if hasRelative {
		if !visiblePath(rel) {
			return nil, "", fs.ErrNotExist
		}
	} else {
		rel = "."
	}
	for _, configured := range l.roots {
		if configured.Name == name {
			root, err := os.OpenRoot(configured.Path)
			if err != nil {
				return nil, "", fs.ErrNotExist
			}
			return root, rel, nil
		}
	}
	return nil, "", fs.ErrNotExist
}

type directory struct {
	folders, images, archives []string
}

func (d directory) kind() Kind {
	switch {
	case len(d.images) == 0:
		return Folder
	case len(d.folders) == 0:
		return BookFolder
	default:
		return FolderImages
	}
}

func scan(root *os.Root, rel string) (directory, error) {
	dir, err := root.OpenRoot(filepath.FromSlash(rel))
	if err != nil {
		return directory{}, err
	}
	defer dir.Close()
	entries, err := fs.ReadDir(dir.FS(), ".")
	if err != nil {
		return directory{}, err
	}
	var contents directory
	for _, entry := range entries {
		name := entry.Name()
		if !visibleName(name) {
			continue
		}
		mode := entry.Type()
		if mode&fs.ModeSymlink != 0 {
			info, err := root.Stat(filepath.FromSlash(path.Join(rel, name)))
			if err != nil {
				continue
			}
			mode = info.Mode()
		}
		switch {
		case mode.IsDir():
			contents.folders = append(contents.folders, name)
		case mode.IsRegular() && isImage(name):
			contents.images = append(contents.images, name)
		case mode.IsRegular() && isArchive(name):
			contents.archives = append(contents.archives, name)
		}
	}
	return contents, nil
}

func openRegular(root *os.Root, rel string) (*os.File, fs.FileInfo, error) {
	name := filepath.FromSlash(rel)
	info, err := root.Stat(name)
	if err != nil || !info.Mode().IsRegular() {
		return nil, nil, fs.ErrNotExist
	}
	file, err := root.Open(name)
	if err != nil {
		return nil, nil, fs.ErrNotExist
	}
	info, err = file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		file.Close()
		return nil, nil, fs.ErrNotExist
	}
	return file, info, nil
}

func visiblePath(name string) bool {
	for segment := range strings.SplitSeq(name, "/") {
		if !visibleName(segment) {
			return false
		}
	}
	return true
}

func visibleName(name string) bool {
	return name != "" && name[0] != '.' && utf8.ValidString(name) && !strings.ContainsAny(name, "/\\\x00")
}

func isImage(name string) bool {
	switch strings.ToLower(path.Ext(name)) {
	case ".png", ".jpg", ".jpeg", ".gif", ".webp":
		return true
	}
	return false
}

func isArchive(name string) bool {
	ext := strings.ToLower(path.Ext(name))
	return ext == ".zip" || ext == ".cbz"
}
