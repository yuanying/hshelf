package library

import (
	"cmp"
	"strings"
)

func naturalCompare(a, b string) int {
	x, y := strings.ToLower(a), strings.ToLower(b)
	for len(x) > 0 && len(y) > 0 {
		if digit(x[0]) && digit(y[0]) {
			i, j := endOfDigits(x), endOfDigits(y)
			n, m := strings.TrimLeft(x[:i], "0"), strings.TrimLeft(y[:j], "0")
			if order := cmp.Compare(len(n), len(m)); order != 0 {
				return order
			}
			if order := cmp.Compare(n, m); order != 0 {
				return order
			}
			x, y = x[i:], y[j:]
			continue
		}
		if order := cmp.Compare(x[0], y[0]); order != 0 {
			return order
		}
		x, y = x[1:], y[1:]
	}
	if order := cmp.Compare(len(x), len(y)); order != 0 {
		return order
	}
	return cmp.Compare(a, b)
}

func digit(b byte) bool {
	return '0' <= b && b <= '9'
}

func endOfDigits(s string) int {
	i := 0
	for i < len(s) && digit(s[i]) {
		i++
	}
	return i
}
