package reading

import (
	"iter"
	"strings"
)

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

type Target struct {
	Path         string
	DirectImages bool
}

func Resolve(target Target, values map[Target]Overrides) (Settings, Sources) {
	settings := Settings{Direction: LTR, CoverAlone: true}
	var sources Sources
	for candidate := range ancestors(target) {
		own := values[candidate]
		if sources.Direction == nil && own.Direction != nil {
			settings.Direction = *own.Direction
			sources.Direction = new(candidate.Path)
		}
		if sources.CoverAlone == nil && own.CoverAlone != nil {
			settings.CoverAlone = *own.CoverAlone
			sources.CoverAlone = new(candidate.Path)
		}
		if sources.Direction != nil && sources.CoverAlone != nil {
			break
		}
	}
	return settings, sources
}

func ancestors(target Target) iter.Seq[Target] {
	return func(yield func(Target) bool) {
		if target.DirectImages && !yield(target) {
			return
		}
		for path := target.Path; path != ""; path = path[:strings.LastIndexByte(path, '/')] {
			if !yield(Target{Path: path}) {
				return
			}
		}
	}
}
