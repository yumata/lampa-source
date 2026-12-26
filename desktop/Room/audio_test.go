package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"io"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestAudioRanges(t *testing.T) {
	wav := newPCM(context.Background(), "", "", 0, 5)
	h := make([]byte, 44)
	if _, e := io.ReadFull(wav, h); e != nil || string(h[:4]) != "RIFF" || string(h[8:12]) != "WAVE" || int(binary.LittleEndian.Uint32(h[40:])) != stride*5 {
		t.Fatal("header")
	}
	if _, e := wav.Seek(-1, io.SeekStart); e == nil {
		t.Fatal("negative seek")
	}
	if n, e := wav.Seek(0, io.SeekEnd); e != nil || n != int64(stride*5+44) {
		t.Fatal("length")
	}
}
func TestSavedAC3(t *testing.T) {
	ff := codecTool("ffmpeg")
	if ff == "" || codecTool("ffprobe") == "" {
		t.Skip("local FFmpeg is not installed")
	}
	f := filepath.Join(t.TempDir(), "sound.mkv")
	if output, e := exec.Command(ff, "-nostdin", "-v", "error", "-f", "lavfi", "-i", "sine=duration=4:sample_rate=48000", "-c:a", "ac3", f).CombinedOutput(); e != nil {
		t.Fatal(e, string(output))
	}
	call := func(query, rg string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		q := httptest.NewRequest(http.MethodGet, "/item?iskra="+query, nil)
		if rg != "" {
			q.Header.Set("Range", rg)
		}
		if !audioRoute(w, q, f) {
			t.Fatal("no route")
		}
		return w
	}
	r := call("tracks", "")
	if !strings.Contains(r.Body.String(), "ac3") {
		t.Fatal("track missing", r.Code, r.Body.String())
	}
	r = call("pcm&track=0&length=4", "bytes=112345-118344")
	if r.Code != 206 || r.Body.Len() != 6000 || bytes.Equal(r.Body.Bytes(), make([]byte, 6000)) {
		t.Fatal("PCM seek failed", r.Code, r.Body.Len())
	}
	if call("pcm&track=-1&length=4", "").Code != 400 || call("pcm&track=0&length=NaN", "").Code != 400 {
		t.Fatal("invalid audio parameters")
	}
}
