package library

import (
	"archive/zip"
	"errors"
	"os"
	"slices"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/encoding/japanese"
)

const zipUTF8Flag = 1 << 11

func openArchive(root *os.Root, rel string) (*Book, error) {
	file, info, err := openRegular(root, rel)
	if err != nil {
		return nil, err
	}
	zr, err := zip.NewReader(file, info.Size())
	if err != nil && !errors.Is(err, zip.ErrInsecurePath) {
		file.Close()
		return nil, ErrUnreadable
	}
	book := &Book{close: file.Close}
	for _, member := range zr.File {
		name := member.Name
		if member.Flags&zipUTF8Flag == 0 && !utf8.ValidString(name) {
			decoded, err := japanese.ShiftJIS.NewDecoder().String(name)
			if err != nil || strings.ContainsRune(decoded, utf8.RuneError) {
				continue
			}
			name = decoded
		}
		if !visiblePath(name) || !member.Mode().IsRegular() || !isImage(name) {
			continue
		}
		book.Pages = append(book.Pages, Page{Name: name, openImage: func() (*PageSource, error) {
			body, err := member.Open()
			if err != nil {
				return nil, ErrUnreadable
			}
			return &PageSource{ReadCloser: body, SourcePath: file.Name(), ModTime: info.ModTime(), SourceSize: info.Size()}, nil
		}})
	}
	slices.SortStableFunc(book.Pages, func(a, b Page) int { return compareArchivePaths(a.Name, b.Name) })
	return book, nil
}

func compareArchivePaths(a, b string) int {
	for {
		x, aRest, aDir := strings.Cut(a, "/")
		y, bRest, bDir := strings.Cut(b, "/")
		if aDir != bDir {
			if aDir {
				return 1
			}
			return -1
		}
		if order := naturalCompare(x, y); order != 0 || !aDir {
			return order
		}
		a, b = aRest, bRest
	}
}
