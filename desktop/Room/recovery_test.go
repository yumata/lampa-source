package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"testing"
	"time"
)

func TestRecoverDroppedStream(t *testing.T) {
	t.Chdir(t.TempDir())
	var count atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if q.URL.Path == "/torrents" {
			fmt.Fprint(w, `{"file_stats":[{"id":9,"path":"test.mkv","length":12}]}`)
			return
		}
		if count.Add(1) == 1 {
			w.Header().Set("Content-Length", "12")
			fmt.Fprint(w, "abcde")
			return
		}
		if q.Header.Get("Range") != "bytes=5-" {
			t.Error("lost partial file")
		}
		w.Header().Set("Content-Range", "bytes 5-11/12")
		w.WriteHeader(206)
		fmt.Fprint(w, "fghijkl")
	}))
	defer srv.Close()
	m := &MovieFile{ID: "abcdefghijklmnop", Selection: Selection{Title: "test", Hash: "abcdefabcdefabcdefabcdefabcdefabcdefabcd"}, Dir: t.TempDir(), State: "metadata"}
	lib := &library{base: srv.URL, Items: []*MovieFile{m}}
	if err := lib.transfer(context.Background(), m, time.Millisecond); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(m.path())
	if err != nil || string(data) != "abcdefghijkl" || count.Load() != 2 {
		t.Fatal("wrong data after reconnect")
	}
}
