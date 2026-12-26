package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os/exec"
	"strconv"
	"time"
)

// Input comes only from the indexed library or its validated loopback proxy.
func mediaCommand(ctx context.Context, name string, args []string, limit int64) ([]byte, error) {
	exe := codecTool(name)
	if exe == "" {
		return nil, errors.New("decoder unavailable")
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe, args...)
	hideDecoder(cmd)
	out, e := cmd.StdoutPipe()
	if e != nil {
		return nil, e
	}
	if e = cmd.Start(); e != nil {
		return nil, e
	}
	data, e := io.ReadAll(io.LimitReader(out, limit+1))
	if e != nil || int64(len(data)) > limit {
		cancel()
		cmd.Wait()
		return nil, errors.New("result exceeds limit")
	}
	if e = cmd.Wait(); e != nil {
		return nil, e
	}
	return data, nil
}
func mediaInfo(ctx context.Context, path string) ([]byte, error) {
	args := append(codecArgs(path), "-show_entries", "stream=index,codec_type,codec_name,channels:stream_tags=language,title:stream_disposition=default,forced,hearing_impaired:chapter=start_time,end_time:chapter_tags=title:format=duration", "-of", "json")
	return mediaCommand(ctx, "ffprobe", args, 1<<20)
}
func mediaRoute(w http.ResponseWriter, q *http.Request, path, mode string) {
	ctx, cancel := context.WithTimeout(q.Context(), 28*time.Second)
	defer cancel()
	if mode == "media" {
		if codecTool("ffprobe") == "" {
			fail(w, 503)
			return
		}
		data, e := mediaInfo(ctx, path)
		if e != nil || !json.Valid(data) {
			fail(w, 422)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Write(data)
		return
	}
	n, e := strconv.Atoi(q.URL.Query().Get("track"))
	start, err := strconv.Atoi(q.URL.Query().Get("from"))
	if e != nil || n < 0 || n > 127 || err != nil || start < 0 || start > 86400 {
		fail(w, 400)
		return
	}
	// Rebase timestamps at the window start. Overlap covers cues crossing boundaries.
	args := append([]string{"-nostdin", "-ss", strconv.Itoa(start)}, codecArgs(path)...)
	args = append(args, "-t", "150", "-map", "0:s:"+strconv.Itoa(n), "-an", "-vn", "-dn", "-c:s", "webvtt", "-f", "webvtt", "pipe:1")
	data, e := mediaCommand(ctx, "ffmpeg", args, 3<<20)
	if e != nil || !bytes.HasPrefix(data, []byte("WEBVTT")) {
		fail(w, 422)
		return
	}
	w.Header().Set("Content-Type", "text/vtt; charset=utf-8")
	w.Write(data)
}
