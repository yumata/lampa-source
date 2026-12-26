package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// A stream identifier can only address an indexed item on the selected TorrServer.
// FFmpeg reads it through the private loopback origin. No redirects or client URLs.
var audioID = regexp.MustCompile(`^voice/([a-fA-F0-9]{40})/([1-9][0-9]{0,6})\.(mkv|mp4|m4v|mov|webm|avi|ts|m2ts)$`)

func (l *library) torrentAudio(w http.ResponseWriter, q *http.Request, id string) {
	l.mu.Lock()
	blocked, base := l.torrentsBlocked, l.base
	l.mu.Unlock()
	if blocked {
		fail(w, 503)
		return
	}
	m := audioID.FindStringSubmatch(id)
	if m == nil {
		fail(w, 404)
		return
	}
	if q.URL.Query().Get("iskra") != "" {
		decodeAudio(w, q, l.origin+id)
		return
	}
	req, err := http.NewRequestWithContext(q.Context(), q.Method, base+"/stream?link="+m[1]+"&index="+m[2]+"&play", nil)
	if err != nil {
		fail(w, 400)
		return
	}
	if r := q.Header.Get("Range"); r != "" {
		req.Header.Set("Range", r)
	}
	res, err := libClient.Do(req)
	if err != nil {
		fail(w, 502)
		return
	}
	defer res.Body.Close()
	if res.StatusCode != 200 && res.StatusCode != 206 {
		fail(w, 502)
		return
	}
	for _, k := range []string{"Content-Length", "Content-Range", "Accept-Ranges"} {
		if v := res.Header.Get(k); v != "" {
			w.Header().Set(k, v)
		}
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(res.StatusCode)
	if q.Method != "HEAD" {
		io.Copy(w, res.Body)
	}
}
func codecTool(name string) string {
	if runtime.GOOS == "windows" {
		local, program := os.Getenv("LOCALAPPDATA"), os.Getenv("ProgramFiles")
		if filepath.IsAbs(local) {
			matches, _ := filepath.Glob(filepath.Join(local, "Microsoft", "WinGet", "Packages", "Gyan.FFmpeg_Microsoft.Winget.Source_*", "ffmpeg-*", "bin", name+".exe"))
			if len(matches) > 0 {
				return matches[len(matches)-1]
			}
		}
		if filepath.IsAbs(program) {
			candidate := filepath.Join(program, "ffmpeg", "bin", name+".exe")
			if _, err := os.Stat(candidate); err == nil {
				return candidate
			}
		}
	}
	if p, err := exec.LookPath(name); err == nil && filepath.IsAbs(p) {
		return p
	}
	return ""
}

var decoderSlots = make(chan struct{}, 5)

func codecArgs(path string) []string {
	format := "mov"
	switch strings.ToLower(filepath.Ext(path)) {
	case ".mkv", ".webm":
		format = "matroska"
	case ".ts", ".m2ts":
		format = "mpegts"
	case ".avi":
		format = "avi"
	}
	protocols := "file"
	if strings.HasPrefix(path, "http://127.0.0.1:") {
		protocols = "http,tcp"
	}
	return []string{"-v", "error", "-protocol_whitelist", protocols, "-f", format, "-i", path}
}

type audioInfo struct {
	Streams []struct {
		Codec    string `json:"codec_name"`
		Channels int    `json:"channels"`
		Tags     struct{ Language, Title string }
	}
}

func audioRoute(w http.ResponseWriter, q *http.Request, path string) bool {
	mode := q.URL.Query().Get("iskra")
	if mode == "" {
		return false
	}
	if q.Method != "GET" && q.Method != "HEAD" {
		fail(w, 405)
		return true
	}
	w.Header().Set("Cache-Control", "no-store")
	file, err := os.Lstat(path)
	if err != nil || !file.Mode().IsRegular() || !filepath.IsAbs(path) || !videoExt.MatchString(path) {
		fail(w, 404)
		return true
	}
	return decodeAudio(w, q, path)
}
func decodeAudio(w http.ResponseWriter, q *http.Request, path string) bool {
	mode := q.URL.Query().Get("iskra")
	w.Header().Set("Cache-Control", "no-store")
	select {
	case decoderSlots <- struct{}{}:
		defer func() { <-decoderSlots }()
	default:
		fail(w, 503)
		return true
	}
	if mode == "media" || mode == "captions" {
		mediaRoute(w, q, path, mode)
		return true
	}
	ff := codecTool("ffmpeg")
	if ff == "" {
		fail(w, 503)
		return true
	}
	if mode == "tracks" {
		ctx, cancel := context.WithTimeout(q.Context(), 8*time.Second)
		defer cancel()
		args := append(codecArgs(path), "-select_streams", "a", "-show_entries", "stream=codec_name,channels:stream_tags=language,title", "-of", "json")
		cmd := exec.CommandContext(ctx, codecTool("ffprobe"), args...)
		hideDecoder(cmd)
		var info audioInfo
		data, err := cmd.Output()
		if err != nil || json.Unmarshal(data, &info) != nil {
			fail(w, 422)
			return true
		}
		jsonOut(w, info.Streams)
		return true
	}
	n, e := strconv.Atoi(q.URL.Query().Get("track"))
	seconds, err := strconv.ParseFloat(q.URL.Query().Get("length"), 64)
	if mode != "pcm" || e != nil || n < 0 || n > 127 || err != nil || math.IsNaN(seconds) || seconds <= 0 || seconds > 21600 {
		fail(w, 400)
		return true
	}
	// A seekable stereo WAV, generated from the requested position. No copy of the film.
	b := newPCM(q.Context(), ff, path, n, seconds)
	defer b.close()
	w.Header().Set("Content-Type", "audio/wav")
	http.ServeContent(w, q, "audio.wav", time.Time{}, b)
	return true
}

const samples = 48000
const stride = samples * 4

type pcmStream struct {
	ctx          context.Context
	exe, path    string
	track        int
	offset, size int64
	header       []byte
	cmd          *exec.Cmd
	src          io.ReadCloser
}

func newPCM(ctx context.Context, exe, path string, n int, seconds float64) *pcmStream {
	length := int64(seconds*samples) * 4
	var h bytes.Buffer
	h.WriteString("RIFF")
	put := func(v any) { binary.Write(&h, binary.LittleEndian, v) }
	put(uint32(length + 36))
	h.WriteString("WAVEfmt ")
	put(uint32(16))
	put(uint16(1))
	put(uint16(2))
	put(uint32(samples))
	put(uint32(stride))
	put(uint16(4))
	put(uint16(16))
	h.WriteString("data")
	put(uint32(length))
	return &pcmStream{ctx: ctx, exe: exe, path: path, track: n, size: length + 44, header: h.Bytes()}
}
func (b *pcmStream) close() {
	if b.cmd != nil {
		b.src.Close()
		b.cmd.Process.Kill()
		b.cmd.Wait()
		b.cmd = nil
		b.src = nil
	}
}
func (b *pcmStream) Seek(off int64, whence int) (int64, error) {
	switch whence {
	case io.SeekEnd:
		off += b.size
	case io.SeekCurrent:
		off += b.offset
	case io.SeekStart:
	default:
		return 0, errors.New("bad whence")
	}
	if off < 0 || off > b.size {
		return b.offset, errors.New("bad offset")
	}
	if off != b.offset {
		b.close()
		b.offset = off
	}
	return off, nil
}
func (b *pcmStream) Read(dst []byte) (int, error) {
	if b.offset >= b.size {
		return 0, io.EOF
	}
	if b.offset < 44 {
		n := copy(dst, b.header[b.offset:])
		b.offset += int64(n)
		return n, nil
	}
	if b.cmd == nil {
		pos := b.offset - 44
		args := append([]string{"-nostdin", "-ss", fmt.Sprintf("%.7f", float64(pos/4)/samples)}, codecArgs(b.path)...)
		args = append(args, "-map", "0:a:"+strconv.Itoa(b.track), "-vn", "-sn", "-dn", "-ac", "2", "-ar", strconv.Itoa(samples), "-f", "s16le", "-")
		cmd := exec.CommandContext(b.ctx, b.exe, args...)
		hideDecoder(cmd)
		reader, err := cmd.StdoutPipe()
		if err != nil {
			return 0, err
		}
		if err = cmd.Start(); err != nil {
			reader.Close()
			return 0, err
		}
		b.cmd = cmd
		b.src = reader
		if _, err = io.CopyN(io.Discard, b.src, pos%4); err != nil {
			return 0, err
		}
	}
	if int64(len(dst)) > b.size-b.offset {
		dst = dst[:b.size-b.offset]
	}
	n, err := b.src.Read(dst)
	if err == io.EOF && n == 0 && b.offset > 44 && b.size-b.offset <= stride*2 {
		clear(dst)
		n = len(dst)
		err = nil
	}
	b.offset += int64(n)
	return n, err
}
