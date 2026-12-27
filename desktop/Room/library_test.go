package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func TestRoomQueueAppend(t *testing.T) {
	dir := t.TempDir()
	video := filepath.Join(dir, "next.mp4")
	if err := os.WriteFile(video, []byte("test"), 0600); err != nil {
		t.Fatal(err)
	}
	var paths []string
	var mu sync.RWMutex
	h := serveRoomFiles(http.NotFoundHandler(), "local", &paths, &mu)
	load := func(url string) *httptest.ResponseRecorder {
		response := httptest.NewRecorder()
		h.ServeHTTP(response, httptest.NewRequest("GET", url, nil))
		return response
	}
	if load("/saved/local/0").Code != 404 {
		t.Fatal("served a file before selection")
	}
	var input bytes.Buffer
	enc := json.NewEncoder(&input)
	for _, files := range [][]string{{"relative.mp4"}, {video, video}, {video + ".bad"}, {video}, {video}} {
		if err := enc.Encode(files); err != nil {
			t.Fatal(err)
		}
	}
	readRoomFiles(json.NewDecoder(&input), &paths, &mu)
	if len(paths) != 1 || load("/saved/local/0").Body.String() != "test" {
		t.Fatal("bad appended playlist")
	}
	if load("/saved/foreign/0").Code != 404 || load("/saved/local/1").Code != 404 {
		t.Fatal("unexpected file access")
	}
	if strings.Contains(load("/saved/local/list").Body.String(), dir) {
		t.Fatal("leaked directory")
	}
}

func TestLibraryResume(t *testing.T) {
	t.Chdir(t.TempDir())
	const hash = "abcdefabcdefabcdefabcdefabcdefabcdefabcd"
	body := []byte("video-contents")
	for _, bad := range []bool{true, false} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
			switch q.URL.Path {
			case "/torrents":
				fmt.Fprintf(w, `{"file_stats":[{"id":1,"path":"movie.mp4","length":%d}]}`, len(body))
			case "/stream/movie.mp4":
				if q.Header.Get("Range") != "bytes=5-" {
					t.Error("Missing range")
				}
				if bad {
					w.Write(body)
					return
				}
				w.Header().Set("Content-Range", fmt.Sprintf("bytes 5-%d/%d", len(body)-1, len(body)))
				w.WriteHeader(http.StatusPartialContent)
				w.Write(body[5:])
			default:
				t.Error(q.URL.Path)
			}
		}))
		m := &MovieFile{ID: "abcdefghijklmnop", Selection: Selection{Title: "test", Hash: hash, Index: 1}, Name: "test [abcdefghijklmnop].mp4", Dir: t.TempDir(), State: "search"}
		if err := os.WriteFile(m.path()+".part", body[:5], 0600); err != nil {
			t.Fatal(err)
		}
		l := &library{Items: []*MovieFile{m}, base: srv.URL}
		err := l.download(context.Background(), m)
		srv.Close()
		if bad {
			if err == nil {
				t.Fatal("accepted incorrect offset")
			}
			b, _ := os.ReadFile(m.path() + ".part")
			if !bytes.Equal(b, body[:5]) {
				t.Fatal("partial file changed")
			}
		} else {
			if err != nil {
				t.Fatal(err)
			}
			b, _ := os.ReadFile(m.path())
			if !bytes.Equal(b, body) {
				t.Fatal("download differs")
			}
			if _, err := os.Stat(m.path() + ".part"); !os.IsNotExist(err) {
				t.Fatal("leftover partial")
			}
		}
	}
}
func TestLibraryBatches(t *testing.T) {
	t.Chdir(t.TempDir())
	l := &library{Folder: t.TempDir()}
	one := Selection{Key: "movie_1", Title: "One"}
	two := Selection{Key: "movie_2", Title: "Two"}
	send := func(cmd instruction) { b, _ := json.Marshal(cmd); l.handle(b) }
	send(instruction{Cmd: "add", Rows: []Selection{two}})
	send(instruction{Cmd: "add", Rows: []Selection{one, two, one}, Group: "pair"})
	if len(l.Items) != 2 || !hasGroup(l.Items[0], "pair") || !hasGroup(l.Items[1], "pair") {
		t.Fatal("duplicate titles")
	}
	x := l.Items[0]
	send(instruction{Cmd: "pause", ID: x.ID})
	if x.State != "paused" {
		t.Fatal("pause")
	}
	send(instruction{Cmd: "resume", ID: x.ID})
	if x.State != "queued" {
		t.Fatal("resume")
	}
	x.Name = "../foreign [" + x.ID + "].mp4"
	if x.path() != "" {
		t.Fatal("outside directory")
	}
	name := filepath.Join(l.Folder, "other.mp4")
	if err := os.WriteFile(name, []byte("other"), 0600); err != nil {
		t.Fatal(err)
	}
	x.Name = "other.mp4"
	send(instruction{Cmd: "remove", ID: x.ID})
	if _, err := os.Stat(name); err != nil || len(l.Items) != 1 {
		t.Fatal("unsafe deletion")
	}
}
func TestLibrarySearch(t *testing.T) {
	good := strings.Repeat("a", 40)
	bad := strings.Repeat("b", 40)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		json.NewEncoder(w).Encode([]release{
			{Title: "Movie (2021) 1080p", Magnet: "magnet:?xt=urn:btih:" + bad, Seed: 100},
			{Title: "Movie (2020) 2160p", Hash: bad, Seed: 120},
			{Title: "Movie (2020) 1080p", Magnet: "magnet:?xt=urn:btih:" + good + "&dn=Movie", Seed: 3},
			{Title: "Movie (2020) 720p", Hash: bad, Seed: 300},
		})
	}))
	defer srv.Close()
	l := &library{base: srv.URL}
	h, err := l.lookup(context.Background(), Selection{Title: "Movie", Year: "2020"})
	if err != nil || h != good {
		t.Fatal("wrong source", err)
	}
	if _, err = l.lookup(context.Background(), Selection{Title: "Movie", Kind: "tv", Year: "2020"}); err == nil {
		t.Fatal("auto picked an episode")
	}
}

func TestPendingEpisodes(t *testing.T) {
	t.Chdir(t.TempDir())
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/torrents" {
			t.Error("transfer before selection")
		}
		fmt.Fprint(w, `{"file_stats":[{"id":1,"path":"S01E02.mp4","length":22},{"id":2,"path":"S01E01.mp4","length":11}]}`)
	}))
	defer srv.Close()
	l := &library{base: srv.URL, Folder: t.TempDir()}
	l.handle([]byte(`{"Cmd":"add","Rows":[{"Key":"tv_123","Kind":"tv","Title":"Show","Hash":"abcdefabcdefabcdefabcdefabcdefabcdefabcd"}]}`))
	m := l.Items[0]
	m.State = "search"
	if l.download(context.Background(), m) != errSelectEpisode || m.State != "choose" {
		t.Fatal("selection required")
	}
	if err := l.save(); err != nil {
		t.Fatal(err)
	}
	raw, _ := os.ReadFile("library.json")
	var restored library
	if err := json.Unmarshal(raw, &restored); err != nil {
		t.Fatal(err)
	}
	restored.handle([]byte(fmt.Sprintf(`{"Cmd":"episodes","ID":"%s","Rows":[{"Index":2},{"Index":1}],"Group":"Season"}`, m.ID)))
	if len(restored.Items) != 2 || restored.Items[0].Index != 2 || restored.Items[1].State != "queued" {
		t.Fatal("episode queue lost")
	}
}
