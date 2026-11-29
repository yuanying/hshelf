package library

import (
	"errors"
	"io/fs"
)

func (l Library) OpenCover(id string) (*Book, error) {
	book, err := l.OpenBook(id, true)
	switch {
	case err == nil:
		if len(book.Pages) != 0 {
			return book, nil
		}
		book.Close()
		return nil, fs.ErrNotExist
	case !errors.Is(err, fs.ErrNotExist):
		return nil, err
	}

	entries, err := l.Entries(id)
	if err != nil {
		return nil, err
	}
	for _, entry := range entries {
		if (entry.Kind != BookFolder && entry.Kind != Archive) || entry.Unreadable || entry.PageCount == 0 {
			continue
		}
		book, err := l.OpenBook(entry.Path, false)
		if err != nil {
			continue
		}
		if len(book.Pages) != 0 {
			return book, nil
		}
		book.Close()
	}
	return nil, fs.ErrNotExist
}
