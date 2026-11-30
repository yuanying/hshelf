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
	roots  []config.Root
	covers *coverCache
}

func New(roots []config.Root) Library {
	return Library{roots: slices.Clone(roots), covers: &coverCache{}}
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
	if len(contents.pages) > 0 {
		name := "このフォルダの画像"
		if contents.hasVideos {
			name = "このフォルダの画像・動画"
		}
		entries = append(entries, Entry{Kind: FolderImages, Name: name, Path: id, PageCount: len(contents.pages)})
	}
	childrenStart := len(entries)
	for _, name := range contents.folders {
		entry := Entry{Kind: Folder, Name: name, Path: id + "/" + name}
		child, err := scan(root, path.Join(rel, name))
		if err == nil && child.kind() == BookFolder {
			entry.Kind = BookFolder
			entry.PageCount = len(child.pages)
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

func (l Library) Inspect(id string) (Kind, int, error) {
	root, rel, err := l.openRoot(id)
	if err != nil {
		return "", 0, err
	}
	defer root.Close()
	info, err := root.Stat(filepath.FromSlash(rel))
	if err != nil {
		return "", 0, fs.ErrNotExist
	}
	if info.IsDir() {
		contents, err := scan(root, rel)
		if err != nil {
			return "", 0, fs.ErrNotExist
		}
		return contents.kind(), len(contents.pages), nil
	}
	if !info.Mode().IsRegular() || !isArchive(rel) {
		return "", 0, fs.ErrNotExist
	}
	book, err := openArchive(root, rel)
	if err != nil {
		return Archive, 0, err
	}
	defer book.Close()
	return Archive, len(book.Pages), nil
}

type Book struct {
	Pages []Page
	close func() error
}

func (b *Book) Close() error {
	return b.close()
}

type PageKind string

const (
	ImagePage PageKind = "image"
	VideoPage PageKind = "video"
)

type Page struct {
	Name      string
	Video     *Video
	openImage func() (*PageSource, error)
}

func (p Page) Kind() PageKind {
	if p.Video != nil {
		return VideoPage
	}
	return ImagePage
}

func (p Page) HasImage() bool {
	return p.openImage != nil
}

func (p Page) OpenImage() (*PageSource, error) {
	if !p.HasImage() {
		return nil, fs.ErrNotExist
	}
	return p.openImage()
}

type Video struct {
	Name, ContentType string
	root              *os.Root
	rel               string
}

func (v *Video) Open() (*os.File, fs.FileInfo, error) {
	return openRegular(v.root, v.rel)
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
	sortFolderPages(contents.pages)
	book := &Book{Pages: make([]Page, 0, len(contents.pages)), close: root.Close}
	for _, files := range contents.pages {
		book.Pages = append(book.Pages, files.page(root, rel))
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

type pageFiles struct {
	image, video string
}

func (p pageFiles) name() string {
	if p.image != "" {
		return p.image
	}
	return p.video
}

func sortFolderPages(pages []pageFiles) {
	slices.SortStableFunc(pages, func(a, b pageFiles) int { return naturalCompare(a.name(), b.name()) })
}

func (p pageFiles) page(root *os.Root, rel string) Page {
	page := Page{Name: p.name()}
	if p.image != "" {
		page.openImage = func() (*PageSource, error) {
			file, info, err := openRegular(root, path.Join(rel, p.image))
			if err != nil {
				return nil, err
			}
			return &PageSource{ReadCloser: file, SourcePath: file.Name(), ModTime: info.ModTime(), SourceSize: info.Size()}, nil
		}
	}
	if p.video != "" {
		page.Video = &Video{Name: p.video, ContentType: videoContentType(p.video), root: root, rel: path.Join(rel, p.video)}
	}
	return page
}

type directory struct {
	folders, archives []string
	pages             []pageFiles
	hasVideos         bool
}

func (d directory) kind() Kind {
	switch {
	case len(d.pages) == 0:
		return Folder
	case len(d.folders) == 0:
		return BookFolder
	default:
		return FolderImages
	}
}

func scan(root *os.Root, rel string) (directory, error) {
	return scanDirectory(root, rel, nil)
}

// onUnresolvedLink, if supplied, observes symlinks skipped after a failed Stat.
func scanDirectory(root *os.Root, rel string, onUnresolvedLink func(string)) (directory, error) {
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
	var videos []string
	for _, entry := range entries {
		name := entry.Name()
		if !visibleName(name) {
			continue
		}
		mode := entry.Type()
		if mode&fs.ModeSymlink != 0 {
			link := path.Join(rel, name)
			info, err := root.Stat(filepath.FromSlash(link))
			if err != nil {
				if onUnresolvedLink != nil {
					onUnresolvedLink(link)
				}
				continue
			}
			mode = info.Mode()
		}
		switch {
		case mode.IsDir():
			contents.folders = append(contents.folders, name)
		case mode.IsRegular() && isImage(name):
			contents.pages = append(contents.pages, pageFiles{image: name})
		case mode.IsRegular() && videoContentType(name) != "":
			videos = append(videos, name)
		case mode.IsRegular() && isArchive(name):
			contents.archives = append(contents.archives, name)
		}
	}
	if len(videos) > 0 {
		contents.hasVideos = true
		images := make(map[string][]int)
		for i, page := range contents.pages {
			stem := strings.TrimSuffix(page.image, path.Ext(page.image))
			images[stem] = append(images[stem], i)
		}
		for _, video := range videos {
			stem := strings.TrimSuffix(video, path.Ext(video))
			matches := images[stem]
			if len(matches) == 0 {
				contents.pages = append(contents.pages, pageFiles{video: video})
				continue
			}
			contents.pages[matches[0]].video = video
			images[stem] = matches[1:]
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

func videoContentType(name string) string {
	switch strings.ToLower(path.Ext(name)) {
	case ".mp4":
		return "video/mp4"
	case ".mov":
		return "video/quicktime"
	}
	return ""
}

func isArchive(name string) bool {
	ext := strings.ToLower(path.Ext(name))
	return ext == ".zip" || ext == ".cbz"
}
