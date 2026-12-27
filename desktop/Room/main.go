package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed public/*
var assets embed.FS

func token() string {
	var buf [32]byte
	rand.Read(buf[:])
	return base64.RawURLEncoding.EncodeToString(buf[:])
}
func equal(a, b string) bool { return b != "" && subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }

type playback struct {
	Position float64
	Playing  bool
	Seq      int64
}
type meta struct {
	Size     int64
	Type     string
	Duration float64
	Stream   bool
}
type job struct {
	ID    string
	Start int64
	Count int
	reply chan []byte
}
type room struct {
	offers              map[string]*offer
	ctx                 context.Context
	cancel              context.CancelFunc
	host, guest, cookie string
	meta                meta
	state               playback
	updated, deadline   time.Time
	viewers             map[string]time.Time
	jobs                chan *job
	pending             map[string]*job
	slots               chan struct{}
	publicURL           string
	retrying            bool
}
type service struct {
	direct   bool
	mu       sync.Mutex
	key, lan string
	current  *room
	auto     bool
}

func (s *service) live() *room {
	r := s.current
	if r != nil && (time.Since(r.updated) > 45*time.Second || time.Now().After(r.deadline)) {
		r.cancel()
		s.current = nil
	}
	return s.current
}
func jsonOut(w http.ResponseWriter, data any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(data)
}
func fail(w http.ResponseWriter, code int) { http.Error(w, http.StatusText(code), code) }
func (s *service) handler(guestOnly bool) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Permissions-Policy", "camera=(), geolocation=(), display-capture=(), microphone=(), payment=(), usb=()")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		path := q.URL.Path
		if path == "/" || path == "/room.js" || path == "/queue.js" || path == "/room.css" || path == "/sound.js" || path == "/favicon.ico" {
			if q.Method != "GET" {
				fail(w, 405)
				return
			}
			if path == "/" {
				path = "/index.html"
			}
			data, _ := assets.ReadFile("public" + path)
			w.Header().Set("Content-Type", map[string]string{"/index.html": "text/html; charset=utf-8", "/room.js": "text/javascript; charset=utf-8", "/queue.js": "text/javascript; charset=utf-8", "/room.css": "text/css; charset=utf-8", "/sound.js": "text/javascript; charset=utf-8", "/favicon.ico": "image/x-icon"}[path])
			if guestOnly && path == "/index.html" {
				data = []byte(strings.Replace(string(data), "<body>", "<body data-guest-only>", 1))
			}
			w.Write(data)
			return
		}
		if q.Header.Get("Sec-Fetch-Site") == "cross-site" {
			fail(w, 403)
			return
		}
		if path == "/video" {
			if s.direct {
				fail(w, 403)
				return
			}
			if q.Method != "GET" && q.Method != "HEAD" {
				fail(w, 405)
				return
			}
			s.serveVideo(w, q)
			return
		}
		if q.Method != "POST" {
			fail(w, 405)
			return
		}
		if guestOnly && path != "/join" && path != "/state" && path != "/offer" {
			fail(w, 403)
			return
		}
		key := q.Header.Get("X-Room-Key")
		if key == "" {
			fail(w, 403)
			return
		}
		q.Body = http.MaxBytesReader(w, q.Body, chunk)
		if path == "/create" {
			if !equal(key, s.key) {
				fail(w, 403)
				return
			}
			var m meta
			if json.NewDecoder(io.LimitReader(q.Body, 2048)).Decode(&m) != nil || m.Size < 1 || m.Size > 1<<41 || m.Duration <= 0 || m.Duration > 86400 || (m.Type != "video/mp4" && m.Type != "video/webm" && m.Type != "video/x-matroska") {
				fail(w, 400)
				return
			}
			s.mu.Lock()
			if s.current != nil {
				s.current.cancel()
			}
			ctx, cancel := context.WithCancel(context.Background())
			r := &room{ctx: ctx, cancel: cancel, host: token(), guest: token(), cookie: token(), meta: m, updated: time.Now(), deadline: time.Now().Add(6 * time.Hour), viewers: make(map[string]time.Time), jobs: make(chan *job), pending: make(map[string]*job), slots: make(chan struct{}, 10)}
			r.offers = make(map[string]*offer)
			s.current = r
			s.mu.Unlock()
			if s.auto {
				go s.publishRoom(r)
			}
			jsonOut(w, map[string]any{"host": r.host, "guest": r.guest, "lan": s.lan, "auto": s.auto, "direct": s.direct && m.Stream})
			return
		}
		s.mu.Lock()
		r := s.live()
		if r == nil {
			s.mu.Unlock()
			fail(w, 410)
			return
		}
		if path == "/offer" || path == "/answer" {
			s.mu.Unlock()
			s.signal(w, q, r, key)
			return
		}
		if path == "/join" || path == "/state" {
			if !equal(key, r.guest) {
				s.mu.Unlock()
				fail(w, 410)
				return
			}
			for id, t := range r.viewers {
				if time.Since(t) > 10*time.Second {
					delete(r.viewers, id)
				}
			}
			if path == "/join" {
				s.mu.Unlock()
				if r.meta.Stream && !s.direct {
					http.SetCookie(w, &http.Cookie{Name: "lampaVideo", Value: r.cookie, Path: "/video", HttpOnly: true, Secure: q.TLS != nil || q.Header.Get("X-Forwarded-Proto") == "https", SameSite: http.SameSiteStrictMode})
				}
				// The browser only needs duration and the playback mode.
				jsonOut(w, map[string]any{"meta": map[string]any{"Duration": r.meta.Duration, "Stream": r.meta.Stream}, "viewer": token(), "direct": s.direct && r.meta.Stream})
				return
			}
			if viewer := q.Header.Get("X-Viewer"); len(viewer) == 43 && len(r.viewers) < 100 {
				r.viewers[viewer] = time.Now()
			}
			p := r.state
			if p.Playing {
				p.Position = math.Min(r.meta.Duration, p.Position+time.Since(r.updated).Seconds())
			}
			s.mu.Unlock()
			jsonOut(w, p)
			return
		}
		if !equal(key, r.host) {
			s.mu.Unlock()
			fail(w, 410)
			return
		}
		s.mu.Unlock()
		switch path {
		case "/end":
			s.mu.Lock()
			if s.current == r {
				r.cancel()
				s.current = nil
			}
			s.mu.Unlock()
			w.WriteHeader(204)
		case "/update":
			var p playback
			if json.NewDecoder(io.LimitReader(q.Body, 1024)).Decode(&p) != nil || p.Position < 0 || p.Position > r.meta.Duration+1 && !(s.direct && r.meta.Stream && p.Position <= 86400) {
				fail(w, 400)
				return
			}
			s.mu.Lock()
			if p.Seq > r.state.Seq {
				r.state = p
				r.updated = time.Now()
			}
			count := 0
			for _, t := range r.viewers {
				if time.Since(t) < 6*time.Second {
					count++
				}
			}
			address, retrying := r.publicURL, r.retrying
			var offers []*offer
			for _, item := range r.offers {
				offers = append(offers, item)
			}
			s.mu.Unlock()
			jsonOut(w, map[string]any{"count": count, "address": address, "retrying": retrying, "offers": offers})
		case "/next":
			select {
			case j := <-r.jobs:
				jsonOut(w, j)
			case <-q.Context().Done():
			case <-r.ctx.Done():
				fail(w, 410)
			case <-time.After(12 * time.Second):
				jsonOut(w, nil)
			}
		case "/chunk":
			s.mu.Lock()
			j := r.pending[q.Header.Get("X-Job")]
			s.mu.Unlock()
			if j == nil {
				w.WriteHeader(204)
				return
			}
			data, err := io.ReadAll(io.LimitReader(q.Body, int64(j.Count)+1))
			if err != nil || len(data) != j.Count {
				fail(w, 400)
				return
			}
			select {
			case j.reply <- data:
			default:
			}
			w.WriteHeader(204)
		default:
			fail(w, 404)
		}
	})
}

// The host answers only bounded reads from the single File it selected.
// ServeContent handles byte ranges and seeks. No filesystem or URL is exposed.
const chunk = 1 << 20

type source struct {
	s      *service
	r      *room
	ctx    context.Context
	offset int64
	end    int64
	data   []byte
}

func (f *source) Seek(n int64, whence int) (int64, error) {
	switch whence {
	case io.SeekStart:
	case io.SeekEnd:
		n += f.r.meta.Size
	case io.SeekCurrent:
		n += f.offset
	default:
		return 0, errors.New("bad seek")
	}
	if n < 0 || n > f.r.meta.Size {
		return 0, errors.New("bad position")
	}
	f.offset = n
	f.data = nil
	return n, nil
}
func (f *source) Read(b []byte) (int, error) {
	if f.offset >= f.end {
		return 0, io.EOF
	}
	if f.r.ctx.Err() != nil || f.ctx.Err() != nil {
		return 0, context.Canceled
	}
	if len(f.data) == 0 {
		j := &job{ID: token(), Start: f.offset, Count: int(min(int64(chunk), f.end-f.offset)), reply: make(chan []byte, 1)}
		f.s.mu.Lock()
		f.r.pending[j.ID] = j
		f.s.mu.Unlock()
		defer func() { f.s.mu.Lock(); delete(f.r.pending, j.ID); f.s.mu.Unlock() }()
		timeout := time.NewTimer(25 * time.Second)
		defer timeout.Stop()
		select {
		case f.r.jobs <- j:
		case <-f.r.ctx.Done():
			return 0, context.Canceled
		case <-f.ctx.Done():
			return 0, context.Canceled
		case <-timeout.C:
			return 0, context.DeadlineExceeded
		}
		select {
		case f.data = <-j.reply:
		case <-f.r.ctx.Done():
			return 0, context.Canceled
		case <-f.ctx.Done():
			return 0, context.Canceled
		case <-timeout.C:
			return 0, context.DeadlineExceeded
		}
	}
	n := copy(b, f.data)
	f.offset += int64(n)
	f.data = f.data[n:]
	return n, nil
}
func (s *service) serveVideo(w http.ResponseWriter, q *http.Request) {
	c, err := q.Cookie("lampaVideo")
	s.mu.Lock()
	r := s.live()
	s.mu.Unlock()
	if err != nil || r == nil || !r.meta.Stream || !equal(c.Value, r.cookie) {
		fail(w, 403)
		return
	}
	if strings.Contains(q.Header.Get("Range"), ",") {
		fail(w, 416)
		return
	}
	select {
	case r.slots <- struct{}{}:
		defer func() { <-r.slots }()
	default:
		fail(w, 503)
		return
	}
	w.Header().Set("Content-Type", r.meta.Type)
	// Bound uploads for short probes such as bytes=0-1. ServeContent
	// remains responsible for validating the range and sending its headers.
	end := r.meta.Size
	if header, ok := strings.CutPrefix(q.Header.Get("Range"), "bytes="); ok && q.Header.Get("If-Range") == "" {
		if first, last, found := strings.Cut(header, "-"); found && first != "" {
			if value, err := strconv.ParseInt(last, 10, 64); err == nil && value >= 0 && value < end {
				end = value + 1
			}
		}
	}
	http.ServeContent(w, q, "video", time.Time{}, &source{s: s, r: r, ctx: q.Context(), end: end})
}
func serve(l net.Listener, h http.Handler) {
	srv := &http.Server{Handler: h, ReadHeaderTimeout: 6 * time.Second, ReadTimeout: 35 * time.Second, IdleTimeout: 40 * time.Second, MaxHeaderBytes: 16384}
	log.Fatal(srv.Serve(l))
}
func main() {
	devices := flag.String("devices", "", "Local profile sharing on one private IPv4")
	dedicated := flag.Bool("club", false, "Independent friends and sync server")
	lib := flag.Bool("library", false, "Desktop download queue")
	testPort := flag.Bool("test-port", false, "Isolated fixture")
	saved := flag.Bool("saved", false, "Open a playlist selected by the desktop")
	auto := flag.Bool("auto", false, "Temporary internet invitation from the desktop")
	keygen := flag.Bool("new-key", false, "Generate an independent host key and exit")
	lan := flag.String("lan", "", "Private IPv4 for an ephemeral desktop room")
	bind := flag.String("bind", "127.0.0.1:8787", "Loopback listener for HTTPS proxy")
	flag.Parse()
	if *devices != "" {
		if err := devicesMain(*devices, *testPort); err != nil {
			log.Fatal(err)
		}
		return
	}
	if *dedicated {
		dedicatedClub(*bind)
		return
	}
	if *lib {
		libraryMain(*testPort)
		return
	}
	if *keygen {
		fmt.Println(token())
		return
	}
	s := &service{key: os.Getenv("LAMPA_KEY")}
	go func() {
		for range time.Tick(3 * time.Second) {
			s.mu.Lock()
			s.live()
			s.mu.Unlock()
		}
	}()
	if *auto {
		s.direct = true
		s.auto = !*testPort
		s.key = token()
		host, err := net.Listen("tcp4", "127.0.0.1:0")
		if err != nil {
			log.Fatal(err)
		}
		handler := s.handler(false)
		fragment := ""
		if *saved {
			handler = withPlaylist(handler, s.key)
			fragment = "&saved=1"
		} else {
			go func() { io.Copy(io.Discard, os.Stdin); os.Exit(0) }()
		}
		fmt.Println("http://" + host.Addr().String() + "/#host=" + s.key + "&auto=1" + fragment)
		serve(host, handler)
		return
	}
	if *lan != "" {
		ip := net.ParseIP(*lan)
		if ip.To4() == nil || !(ip.IsPrivate() || ip.IsLoopback()) {
			log.Fatal("Private IPv4 required")
		}
		host, err := net.Listen("tcp4", "127.0.0.1:0")
		if err != nil {
			log.Fatal(err)
		}
		guests, err := net.Listen("tcp4", ip.String()+":0")
		if err != nil {
			log.Fatal(err)
		}
		s.key = token()
		s.lan = "http://" + guests.Addr().String()
		go func() { io.Copy(io.Discard, os.Stdin); os.Exit(0) }()
		go serve(guests, s.handler(true))
		fmt.Println("http://" + host.Addr().String() + "/#host=" + s.key)
		serve(host, s.handler(false))
		return
	}
	if len(s.key) < 24 || strings.ContainsAny(s.key, "\r\n ") {
		log.Fatal("Set LAMPA_KEY to a long random secret (24+ ASCII characters)")
	}
	addr, err := net.ResolveTCPAddr("tcp", *bind)
	if err != nil || !addr.IP.IsLoopback() {
		log.Fatal("Use loopback behind an HTTPS proxy")
	}
	l, err := net.ListenTCP("tcp", addr)
	if err != nil {
		log.Fatal(err)
	}
	log.Println("Lampa Room", l.Addr())
	serve(l, s.handler(false))
}
