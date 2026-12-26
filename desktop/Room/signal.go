package main

import (
	"io"
	"net/http"
	"strings"
	"time"
)

type offer struct {
	ID     string
	SDP    string
	answer chan string
}

// SDP negotiation only. The guest listener cannot answer on the host's behalf.
func (s *service) signal(w http.ResponseWriter, q *http.Request, r *room, key string) {
	answering := q.URL.Path == "/answer"
	if !s.direct || !r.meta.Stream || (answering && !equal(key, r.host)) || (!answering && !equal(key, r.guest)) {
		fail(w, 403)
		return
	}
	raw, err := io.ReadAll(io.LimitReader(q.Body, 32769))
	if err != nil || len(raw) > 32768 || !strings.HasPrefix(string(raw), "v=0") {
		fail(w, 400)
		return
	}
	if answering {
		s.mu.Lock()
		item := r.offers[q.Header.Get("X-Job")]
		s.mu.Unlock()
		if item == nil {
			fail(w, 410)
			return
		}
		if q.Header.Get("X-Reject") == "1" {
			raw = nil
		}
		select {
		case item.answer <- string(raw):
		default:
		}
		w.WriteHeader(204)
		return
	}
	item := &offer{token(), string(raw), make(chan string, 1)}
	s.mu.Lock()
	if len(r.offers) >= 4 {
		s.mu.Unlock()
		fail(w, 429)
		return
	}
	r.offers[item.ID] = item
	s.mu.Unlock()
	defer func() { s.mu.Lock(); delete(r.offers, item.ID); s.mu.Unlock() }()
	select {
	case answer := <-item.answer:
		if answer == "" {
			fail(w, 403)
			return
		}
		jsonOut(w, map[string]string{"sdp": answer})
	case <-time.After(60 * time.Second):
		fail(w, 504)
	case <-q.Context().Done():
	case <-r.ctx.Done():
		fail(w, 410)
	}
}
