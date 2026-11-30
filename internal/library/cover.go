package library

import (
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"time"
)

const maxCoverDescents = 8

// OpenCover calls use in cover priority order until it accepts a page. The
// callback must consume the page before returning; its book is closed here.
// This lets preview rendering decide whether a page is readable without
// generating the same preview twice or changing the definition of a book.
func (l Library) OpenCover(id string, use func(Page, int) bool) error {
	root, rel, err := l.openRoot(id)
	if err != nil {
		return err
	}
	defer root.Close()

	if cached, ok := l.covers.get(id); ok && cached.valid(root) {
		if cached.err != nil {
			return cached.err
		}
		if cached.page.use(root, use) {
			return nil
		}
		// The selected page can become unreadable without changing its
		// directory. Fall back to a fresh search in that case.
	}

	search := coverSearch{root: root, use: use}
	info := search.stat(rel)
	if info == nil {
		return fs.ErrNotExist
	}
	if !info.IsDir() {
		if !info.Mode().IsRegular() || !isArchive(rel) {
			return fs.ErrNotExist
		}
		_, err := search.tryArchive(rel)
		return err
	}

	page, err := search.find(rel)
	if !search.incomplete {
		l.covers.put(id, coverResult{page: page, stamps: search.stamps, err: err})
	}
	return err
}

type coverPage struct {
	rel     string
	index   int
	files   pageFiles
	archive bool
}

func (p coverPage) use(root *os.Root, use func(Page, int) bool) bool {
	if !p.archive {
		return use(p.files.page(root, p.rel), p.index)
	}
	book, err := openArchive(root, p.rel)
	if err != nil {
		return false
	}
	defer book.Close()
	return p.index < len(book.Pages) && use(book.Pages[p.index], p.index)
}

type coverStamp struct {
	rel        string
	mtime      time.Time
	isDir      bool
	size       int64
	unresolved bool
}

type coverResult struct {
	page   coverPage
	stamps []coverStamp
	err    error
}

func (r coverResult) valid(root *os.Root) bool {
	for _, stamp := range r.stamps {
		info, err := root.Stat(filepath.FromSlash(stamp.rel))
		if stamp.unresolved {
			if err == nil {
				return false
			}
			continue
		}
		if err != nil || info.IsDir() != stamp.isDir || !info.ModTime().Equal(stamp.mtime) ||
			(!stamp.isDir && stamp.size != info.Size()) {
			return false
		}
	}
	return true
}

type coverSearch struct {
	root       *os.Root
	use        func(Page, int) bool
	stamps     []coverStamp
	incomplete bool
	unreadable bool
}

func (s *coverSearch) stat(rel string) fs.FileInfo {
	info, err := s.root.Stat(filepath.FromSlash(rel))
	if err != nil {
		s.incomplete = true
		return nil
	}
	s.stamps = append(s.stamps, coverStamp{rel: rel, mtime: info.ModTime(), isDir: info.IsDir(), size: info.Size()})
	return info
}

func (s *coverSearch) scan(rel string) (directory, error) {
	contents, err := scanDirectory(s.root, rel, func(link string) {
		// The target can appear without changing the scanned directory.
		s.stamps = append(s.stamps, coverStamp{rel: link, unresolved: true})
	})
	if err != nil {
		s.incomplete = true
	}
	return contents, err
}

func (s *coverSearch) find(rel string) (coverPage, error) {
	contents, err := s.scan(rel)
	if err != nil {
		return coverPage{}, fs.ErrNotExist
	}
	for depth := 0; ; depth++ {
		if page, ok := s.tryFolder(rel, contents.pages); ok {
			return page, nil
		}
		if depth == maxCoverDescents {
			return coverPage{}, fs.ErrNotExist
		}

		// Entries also orders book folders and archives together by name.
		// Probe in that order, stopping before any later candidate is opened.
		type childEntry struct {
			name  string
			isDir bool
		}
		children := make([]childEntry, 0, len(contents.folders)+len(contents.archives))
		for _, name := range contents.folders {
			children = append(children, childEntry{name: name, isDir: true})
		}
		for _, name := range contents.archives {
			children = append(children, childEntry{name: name})
		}
		slices.SortFunc(children, func(a, b childEntry) int { return naturalCompare(a.name, b.name) })
		var nextRel string
		var next directory
		var nextErr error
		for _, entry := range children {
			child := path.Join(rel, entry.name)
			// An earlier child folder may gain a page and become a book even
			// if the parent directory did not change. Remember its mtime too.
			s.stat(child)
			if !entry.isDir {
				if page, err := s.tryArchive(child); err == nil {
					return page, nil
				}
				continue
			}
			dir, err := s.scan(child)
			switch {
			case err == nil && dir.kind() == BookFolder:
				if page, ok := s.tryFolder(child, dir.pages); ok {
					return page, nil
				}
			case nextRel == "":
				// Entries lists every other child directory as Folder,
				// including those with both pages and subfolders.
				nextRel, next, nextErr = child, dir, err
			}
		}
		if nextRel == "" {
			if s.unreadable {
				return coverPage{}, ErrUnreadable
			}
			return coverPage{}, fs.ErrNotExist
		}
		if nextErr != nil {
			return coverPage{}, fs.ErrNotExist
		}
		rel, contents = nextRel, next
	}
}

func (s *coverSearch) tryFolder(rel string, pages []pageFiles) (coverPage, bool) {
	sortFolderPages(pages)
	for index, files := range pages {
		if s.use(files.page(s.root, rel), index) {
			return coverPage{rel: rel, index: index, files: files}, true
		}
		s.unreadable = true
		// Repairs to rejected pages can change the selection without adding
		// directory entries. Accepted pages use the preview's own fresh stat.
		if files.image != "" {
			s.stat(path.Join(rel, files.image))
		}
		if files.video != "" {
			s.stat(path.Join(rel, files.video))
		}
	}
	return coverPage{}, false
}

func (s *coverSearch) tryArchive(rel string) (coverPage, error) {
	book, err := openArchive(s.root, rel)
	if err != nil {
		return coverPage{}, err
	}
	defer book.Close()
	for index, page := range book.Pages {
		if s.use(page, index) {
			return coverPage{rel: rel, index: index, archive: true}, nil
		}
	}
	if len(book.Pages) > 0 {
		s.unreadable = true
		return coverPage{}, ErrUnreadable
	}
	return coverPage{}, fs.ErrNotExist
}
