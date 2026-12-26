package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestTrackersDuringDownload(t *testing.T) {
	t.Chdir(t.TempDir())
	hash := strings.Repeat("a", 40)
	announce := "udp://tracker.opentrackr.org:1337/announce"
	magnet := publicMagnet(hash, []string{announce, announce, "http://localhost/announce", announce + "?key=private", "https://example.com/announce"})
	if len(publicTrackers(magnet, strings.Repeat("b", 40))) != 0 {
		t.Fatal("wrong hash matched")
	}
	rows := []release{{Title: "Film 2021 1080p", Magnet: magnet, Seed: 42}}
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/search/":
			json.NewEncoder(w).Encode(rows)
		case "/torrents":
			var data map[string]any
			json.NewDecoder(r.Body).Decode(&data)
			if data["link"] != publicMagnet(hash, []string{announce}) {
				t.Error("unexpected announce list")
			}
			w.Write([]byte(`{"file_stats":[{"id":1,"path":"film.mp4","length":3}]}`))
		case "/stream/film.mp4":
			w.Write([]byte("abc"))
		default:
			t.Error("wrong path")
		}
	}))
	defer ts.Close()
	for _, query := range []Selection{{Key: "movie_123", Title: "Film", Year: "2021"}, {Key: "movie_123", Title: "Film", Hash: hash, Magnet: magnet}} {
		l := &library{base: ts.URL, Folder: t.TempDir()}
		b, _ := json.Marshal(instruction{Cmd: "add", Rows: []Selection{query}})
		l.handle(b)
		if l.Items[0].Magnet != "" {
			t.Fatal("saved raw magnet")
		}
		l.Items[0].State = "metadata"
		if err := l.download(context.Background(), l.Items[0]); err != nil {
			t.Fatal(err)
		}
		if len(l.Items[0].Trackers) != 1 {
			t.Fatal("lost tracker")
		}
	}
}
func TestChangeRelease(t *testing.T) {
	t.Chdir(t.TempDir())
	old := &MovieFile{ID: "abcdefghijklmnop", Selection: Selection{Hash: strings.Repeat("a", 40), Key: "movie_1", Kind: "movie", Title: "Film"}, Dir: t.TempDir(), State: "active", Done: 18, Groups: []string{"Collection"}}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	l := &library{Items: []*MovieFile{old}, active: old, cancel: cancel}
	next := Selection{Hash: strings.Repeat("b", 40), Key: "movie_1"}
	if l.switchRelease(old, old.Selection) {
		t.Fatal("switched to self")
	}
	b, _ := json.Marshal(instruction{Cmd: "switchSource", ID: old.ID, Rows: []Selection{next}})
	l.handle(b)
	if len(l.Items) != 2 || ctx.Err() == nil || old.State != "paused" || old.Done != 18 {
		t.Fatal("interrupted file not preserved")
	}
	m := l.Items[0]
	if m.State != "queued" || m.Done != 0 || m.ID == old.ID || !hasGroup(m, "Collection") || hasGroup(old, "Collection") {
		t.Fatal("bad handoff")
	}
	if !l.switchRelease(m, old.Selection) || l.Items[0] != old || old.Done != 18 || len(l.Items) != 2 {
		t.Fatal("resume must reuse original partial")
	}
}
func TestLocalMeter(t *testing.T) {
	dir := t.TempDir()
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/download/32" {
			t.Error("unexpected probe")
		}
		block := bytes.Repeat([]byte{1}, 1<<20)
		for i := 0; i < 32; i++ {
			w.Write(block)
		}
	}))
	defer ts.Close()
	speed, e := measureLocal(ts.URL, dir)
	if e != nil || speed <= 0 {
		t.Fatalf("invalid result %d %v", speed, e)
	}
	if files, _ := os.ReadDir(dir); len(files) != 0 {
		t.Fatal("temporary file remains")
	}
}
