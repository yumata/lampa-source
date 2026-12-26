package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestStreamProbeAndTrackSwitch(t *testing.T) {
	ff := codecTool("ffmpeg")
	if ff == "" || codecTool("ffprobe") == "" {
		t.Skip("FFmpeg missing")
	}
	dir := t.TempDir()
	path := filepath.Join(dir, "voices.mkv")
	sub := filepath.Join(dir, "dialog.srt")
	if err := os.WriteFile(sub, []byte("1\n00:00:00,010 --> 00:00:02,900\nHello\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if out, e := exec.Command(ff, "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=310:duration=5", "-f", "lavfi", "-i", "sine=frequency=960:duration=5", "-i", sub, "-map", "0:a", "-map", "1:a", "-map", "2:s", "-c:a", "ac3", "-c:s", "srt", "-metadata:s:a:1", "title=Alt voice", path).CombinedOutput(); e != nil {
		t.Fatal(e, string(out))
	}
	hash := "abababababababababababababababababababab"
	id := "voice/" + hash + "/2.mkv"
	source := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/stream" || r.URL.Query().Get("link") != hash || r.URL.Query().Get("index") != "2" {
			t.Error("unexpected file")
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, path)
	}))
	defer source.Close()
	l := library{base: source.URL}
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/local/"+id {
			http.NotFound(w, r)
			return
		}
		l.torrentAudio(w, r, id)
	}))
	defer proxy.Close()
	l.origin = proxy.URL + "/local/"
	get := func(query string, part bool) []byte {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", l.origin+id+"?iskra="+query, nil)
		if part {
			r.Header.Set("Range", "bytes=200044-232043")
		}
		l.torrentAudio(w, r, id)
		if w.Code >= 300 {
			t.Fatalf("query %s failed: %d", query, w.Code)
		}
		return w.Body.Bytes()
	}
	if !bytes.Contains(get("media", false), []byte("Alt voice")) || !bytes.Contains(get("captions&track=0&from=0", false), []byte("Hello")) {
		t.Fatal("missing tag or caption")
	}
	a := get("pcm&track=0&length=5", true)
	b := get("pcm&track=1&length=5", true)
	if len(a) != 32000 || len(b) != len(a) || bytes.Equal(a, b) || bytes.Equal(a, make([]byte, len(a))) || bytes.Equal(b, make([]byte, len(b))) {
		t.Fatal("expected two different non-silent tracks", len(a), len(b))
	}
}
func TestEpisodeNext(t *testing.T) {
	first := torFile{ID: 6, Length: 31, Path: "Test Show S01E09.mkv"}
	if second := followingEpisode(first, []torFile{first, {ID: 1, Length: 2, Path: "Test Show S01E10 sample.mkv"}, {ID: 7, Length: 20, Path: "Test Show S02E10.mkv"}, {ID: 2, Length: 45, Path: "Test Show S01E10.mkv"}}); second.ID != 2 {
		t.Fatalf("next %+v", second)
	}
	if followingEpisode(first, []torFile{{ID: 1, Length: 20, Path: "S01E10.mkv"}, {ID: 2, Length: 32, Path: "S01E10.mp4"}}).ID != 0 {
		t.Fatal("ambiguous")
	}
	s := Selection{Hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", Kind: "tv", Key: "tv_1", Index: 6}
	m := &MovieFile{Selection: s, NextIndex: 2, State: "ready"}
	l := library{Items: []*MovieFile{m}}
	if l.queueNext(m) {
		t.Fatal("opt in required")
	}
	m.Smart = true
	if !l.queueNext(m) || l.queueNext(m) || len(l.Items) != 2 || l.Items[1].Index != 2 || !l.Items[1].Smart {
		t.Fatal("queue")
	}
	if l.queueNext(l.Items[1]) {
		t.Fatal("recursive")
	}
}
func TestMatchedIntro(t *testing.T) {
	var frames []byte
	for i := 0; i < 24; i++ {
		frames = append(frames, bytes.Repeat([]byte{byte(48 + i*7)}, frameSize)...)
	}
	a := append(make([]byte, 20*frameSize), frames...)
	b := append(make([]byte, 2*frameSize), frames...)
	got := matchingPart(a, b, "intro")
	if got.Start != 18 || got.End != 44 {
		t.Fatal(got)
	}
	static := make([]byte, 42*frameSize)
	if matchingPart(static, static, "credits").End != 0 {
		t.Fatal("false match on stills")
	}
}
func TestReadEmbeddedLanguages(t *testing.T) {
	if codecTool("ffmpeg") == "" || codecTool("ffprobe") == "" {
		t.Skip("FFmpeg missing")
	}
	dir := t.TempDir()
	path := filepath.Join(dir, "sample.mkv")
	sub := filepath.Join(dir, "title.srt")
	if e := os.WriteFile(sub, []byte("1\n00:00:00,000 --> 00:00:00,800\nTest cue\n\n2\n00:02:15,000 --> 00:02:18,000\nLater cue\n"), 0600); e != nil {
		t.Fatal(e)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	if out, e := exec.CommandContext(ctx, codecTool("ffmpeg"), "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=80x48:r=3:d=145", "-f", "lavfi", "-i", "anullsrc=r=16000:d=145", "-i", sub, "-map", "0:v", "-map", "1:a", "-map", "1:a", "-map", "2:s", "-c:v", "mpeg4", "-c:a", "aac", "-c:s", "srt", "-metadata:s:a:1", "language=rus", "-metadata:s:a:1", "title=Dub 2", "-disposition:s:0", "forced", path).CombinedOutput(); e != nil {
		t.Fatal(e, string(out))
	}
	data, e := mediaInfo(ctx, path)
	if e != nil || !json.Valid(data) || !bytes.Contains(data, []byte("Dub 2")) || !bytes.Contains(data, []byte("rus")) || !bytes.Contains(data, []byte("forced")) {
		t.Fatal(e, string(data))
	}
	for _, tc := range []struct {
		q       string
		status  int
		message string
	}{{"track=0&from=0", 200, "Test cue"}, {"track=0&from=114", 200, "00:21.000"}, {"track=-1&from=0", 400, ""}, {"track=0&from=-10", 400, ""}} {
		w := httptest.NewRecorder()
		mediaRoute(w, httptest.NewRequest("GET", "/?"+tc.q, nil), path, "captions")
		if w.Code != tc.status || !bytes.Contains(w.Body.Bytes(), []byte(tc.message)) {
			t.Fatalf("%v: %d %s", tc, w.Code, w.Body.String())
		}
	}
	if d := seconds(ctx, path); d < 140 {
		t.Fatal(d)
	}
	frames, e := videoSamples(ctx, path, 0, 15)
	if e != nil || len(frames) != frameSize*15 {
		t.Fatal(e, len(frames))
	}
}
