package library

import (
	"container/list"
	"sync"
)

const maxCoverCacheEntries = 10_000

// Library values share this cache. Only immutable search results, not open
// books, pages with callbacks, or file handles, are retained.
type coverCache struct {
	mu      sync.Mutex
	entries map[string]*list.Element
	recent  list.List
}

type coverCacheEntry struct {
	id     string
	result coverResult
}

func (c *coverCache) get(id string) (coverResult, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if element := c.entries[id]; element != nil {
		c.recent.MoveToFront(element)
		return element.Value.(coverCacheEntry).result, true
	}
	return coverResult{}, false
}

func (c *coverCache) put(id string, result coverResult) {
	c.mu.Lock()
	defer c.mu.Unlock()
	entry := coverCacheEntry{id: id, result: result}
	if element := c.entries[id]; element != nil {
		element.Value = entry
		c.recent.MoveToFront(element)
		return
	}
	if c.entries == nil {
		c.entries = make(map[string]*list.Element)
	}
	c.entries[id] = c.recent.PushFront(entry)
	if len(c.entries) > maxCoverCacheEntries {
		oldest := c.recent.Back()
		delete(c.entries, c.recent.Remove(oldest).(coverCacheEntry).id)
	}
}
