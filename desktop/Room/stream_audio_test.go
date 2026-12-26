package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAudioUsesOnlyLocalStream(t *testing.T) {
	hash := strings.Repeat("b", 40)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if q.URL.Path != "/stream" || q.URL.Query().Get("link") != hash || q.URL.Query().Get("index") != "1" {
			t.Error("unexpected route")
		}
		if q.Header.Get("Range") != "bytes=4-6" {
			t.Error("lost range")
		}
		w.Header().Set("Content-Range", "bytes 4-6/10")
		w.WriteHeader(206)
		io.WriteString(w, "foo")
	}))
	defer srv.Close()
	l := library{base: srv.URL}
	for _, id := range []string{"voice/" + hash + "/0.mp4", "voice/" + hash + "/1.exe", "voice/" + hash + "/2.mkv/file", "voice/" + hash + "/1.mkv"} {
		q := httptest.NewRequest("GET", "/", nil)
		q.Header.Set("Range", "bytes=4-6")
		w := httptest.NewRecorder()
		l.torrentAudio(w, q, id)
		if id == "voice/"+hash+"/1.mkv" {
			if w.Code != 206 || w.Body.String() != "foo" {
				t.Fatal("bad response")
			}
		} else if w.Code != 404 {
			t.Fatal("unexpected identifier")
		}
	}
}
