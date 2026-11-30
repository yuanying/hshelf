package library_test

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/yuanying/hshelf/internal/config"
	"github.com/yuanying/hshelf/internal/library"
)

func TestArchivePageNames(t *testing.T) {
	for _, tt := range []struct {
		name   string
		header zip.FileHeader
		want   []string
	}{
		{
			name:   "decodes CP932 without the UTF-8 flag",
			header: zip.FileHeader{Name: "\x91\xe61\x98\x62/\x95\x5c\x8e\x86.png", NonUTF8: true},
			want:   []string{"第1話/表紙.png"},
		},
		{
			name:   "keeps valid UTF-8 without the UTF-8 flag",
			header: zip.FileHeader{Name: "表紙.png", NonUTF8: true},
			want:   []string{"表紙.png"},
		},
		{
			name:   "does not reinterpret a malformed name marked UTF-8",
			header: zip.FileHeader{Name: "\x95\x5c\x8e\x86.png", Flags: 1 << 11},
		},
		{
			name:   "rejects a name that cannot be decoded as CP932",
			header: zip.FileHeader{Name: "\x81.png", NonUTF8: true},
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			names := archivePageNames(t, []zip.FileHeader{tt.header})
			if !slices.Equal(names, tt.want) {
				t.Errorf("archive page names = %q, want %q", names, tt.want)
			}
		})
	}
}

func TestArchiveOrdersDirectImagesFirstThenCh1Ch1ExtraCh2Ch10(t *testing.T) {
	names := archivePageNames(t, []zip.FileHeader{
		{Name: "ch10/p1.png"}, {Name: "ch2/a/p1.png"}, {Name: "ch2/z.png"}, {Name: "ch1-extra/p1.png"},
		{Name: "ch1/p1.png"}, {Name: "cover.png"},
	})
	want := []string{"cover.png", "ch1/p1.png", "ch1-extra/p1.png", "ch2/z.png", "ch2/a/p1.png", "ch10/p1.png"}
	if !slices.Equal(names, want) {
		t.Errorf("archive page order = %q, want %q", names, want)
	}
}

func archivePageNames(t *testing.T, members []zip.FileHeader) []string {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, member := range members {
		if _, err := zw.CreateHeader(&member); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "Book.zip"), buf.Bytes(), 0600); err != nil {
		t.Fatal(err)
	}
	lib := library.New([]config.Root{{Name: "Comics", Path: root}})
	book, err := lib.OpenBook("/Comics/Book.zip", false)
	if err != nil {
		t.Fatal(err)
	}
	defer book.Close()
	names := make([]string, 0, len(book.Pages))
	for _, page := range book.Pages {
		names = append(names, page.Name)
	}
	return names
}
