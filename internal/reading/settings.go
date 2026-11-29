package reading

import "strings"

type Direction string

const (
	LTR Direction = "ltr"
	RTL Direction = "rtl"
)

type Settings struct {
	Direction  Direction `json:"direction"`
	CoverAlone bool      `json:"coverAlone"`
}

type Overrides struct {
	Direction  *Direction `json:"direction"`
	CoverAlone *bool      `json:"coverAlone"`
}

type Sources struct {
	Direction  *string `json:"direction"`
	CoverAlone *string `json:"coverAlone"`
}

type Change[T any] struct {
	Set   bool
	Value *T
}

type Patch struct {
	Direction  Change[Direction]
	CoverAlone Change[bool]
}

func Resolve(id string, values map[string]Overrides) (Settings, Sources) {
	settings := Settings{Direction: LTR, CoverAlone: true}
	var sources Sources
	for id := range ancestors(id) {
		own := values[id]
		if sources.Direction == nil && own.Direction != nil {
			settings.Direction = *own.Direction
			sources.Direction = new(id)
		}
		if sources.CoverAlone == nil && own.CoverAlone != nil {
			settings.CoverAlone = *own.CoverAlone
			sources.CoverAlone = new(id)
		}
		if sources.Direction != nil && sources.CoverAlone != nil {
			break
		}
	}
	return settings, sources
}

func ancestors(id string) func(func(string) bool) {
	return func(yield func(string) bool) {
		for id := id; id != ""; id = id[:strings.LastIndexByte(id, '/')] {
			if !yield(id) {
				return
			}
		}
	}
}
