package library

import (
	"archive/zip"
	"errors"
	"os"
	"slices"
)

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
		if !visiblePath(member.Name) || !member.Mode().IsRegular() || !isImage(member.Name) {
			continue
		}
		book.Pages = append(book.Pages, Page{Name: member.Name, openImage: func() (*PageSource, error) {
			body, err := member.Open()
			if err != nil {
				return nil, ErrUnreadable
			}
			return &PageSource{ReadCloser: body, SourcePath: file.Name(), ModTime: info.ModTime(), SourceSize: info.Size()}, nil
		}})
	}
	slices.SortStableFunc(book.Pages, func(a, b Page) int { return naturalCompare(a.Name, b.Name) })
	return book, nil
}
