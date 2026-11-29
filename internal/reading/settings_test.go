package reading

import (
	"reflect"
	"testing"
)

func TestResolveInheritsEachSettingFromItsNearestSource(t *testing.T) {
	values := map[Target]Overrides{
		{Path: "/Comics"}:              {Direction: new(RTL), CoverAlone: new(true)},
		{Path: "/Comics/Series"}:       {CoverAlone: new(false)},
		{Path: "/Comics/Series Extra"}: {Direction: new(LTR)},
	}
	got, sources := Resolve(Target{Path: "/Comics/Series/Book.cbz"}, values)
	if want := (Settings{Direction: RTL, CoverAlone: false}); got != want {
		t.Errorf("effective settings = %+v, want %+v", got, want)
	}
	want := Sources{Direction: new("/Comics"), CoverAlone: new("/Comics/Series")}
	if !reflect.DeepEqual(sources, want) {
		t.Errorf("effective setting sources = %+v, want %+v", sources, want)
	}
}
