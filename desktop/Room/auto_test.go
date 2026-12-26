package main

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/cookiejar"
	"os"
	"strings"
	"testing"
	"time"
)

func TestPublicProbe(t *testing.T) {
	if os.Getenv("LAMPA_TEST_PUBLIC") != "1" {
		t.Skip("only on explicit request")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Second)
	defer cancel()
	ok := false
	err := serveTemporary(ctx, http.NotFoundHandler(), func(_ string) { ok = true; cancel() })
	if !ok {
		t.Fatal(err)
	}
}
func TestPublicGuest(t *testing.T) {
	if os.Getenv("LAMPA_TEST_PUBLIC") != "1" {
		t.Skip("only on explicit request")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 80*time.Second)
	defer cancel()
	data := bytes.Repeat([]byte("lampa-room-test-"), 8192)
	r := &room{offers: make(map[string]*offer), ctx: ctx, cancel: cancel, guest: token(), cookie: token(), updated: time.Now(), deadline: time.Now().Add(time.Minute), meta: meta{Stream: true, Type: "video/mp4", Size: int64(len(data)), Duration: 10}, jobs: make(chan *job), pending: make(map[string]*job), slots: make(chan struct{}, 3), viewers: make(map[string]time.Time)}
	s := &service{current: r, auto: true, direct: true}
	go func() {
		for {
			select {
			case <-ctx.Done():
				return
			case j := <-r.jobs:
				j.reply <- data[j.Start : j.Start+int64(j.Count)]
			}
		}
	}()
	go func() {
		for ctx.Err() == nil {
			s.mu.Lock()
			r.updated = time.Now()
			for _, entry := range r.offers {
				select {
				case entry.answer <- "v=0" + strings.Repeat("x", 4400):
				default:
				}
			}
			s.mu.Unlock()
			time.Sleep(150 * time.Millisecond)
		}
	}()
	go s.publishRoom(r)
	var address string
	for n := 0; n < 160; n++ {
		s.mu.Lock()
		address = r.publicURL
		s.mu.Unlock()
		if address != "" {
			break
		}
		time.Sleep(250 * time.Millisecond)
	}
	if address == "" {
		t.Fatal("no link")
	}
	jar, _ := cookiejar.New(nil)
	c := http.Client{Jar: jar, Timeout: 22 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	send := func(method, path, key string, status int) []byte {
		req, _ := http.NewRequestWithContext(ctx, method, address+path, func() io.Reader {
			if path == "/offer" {
				return strings.NewReader("v=0" + strings.Repeat("y", 4800))
			}
			return nil
		}())
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36")
		if key != "" {
			req.Header.Set("X-Room-Key", key)
		}
		if path == "/video" {
			req.Header.Set("Range", "bytes=2-100001")
		}
		res, err := c.Do(req)
		if err != nil {
			t.Fatal("request failed", path, httpsName.ReplaceAllString(err.Error(), "URL"))
		}
		defer res.Body.Close()
		t.Log(path, res.StatusCode)
		if res.StatusCode != status {
			t.Fatal(path, res.StatusCode)
		}
		b, err := io.ReadAll(io.LimitReader(res.Body, 200000))
		t.Log("bytes", len(b))
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	page := string(send("GET", "/", "", 200))
	if !strings.Contains(page, "room.js") {
		t.Fatalf("unexpected landing page, length %d", len(page))
	}
	send("POST", "/create", token(), 403)
	send("GET", "/video", "", 403)
	send("POST", "/join", r.guest, 200)
	send("POST", "/state", r.guest, 200)
	send("GET", "/video", "", 403)
	if len(send("POST", "/offer", r.guest, 200)) < 4400 {
		t.Fatal("Missing answer")
	}
	t.Log("Guest page, permissions and WebRTC signalling OK")
	time.Sleep(18 * time.Second)
	send("POST", "/state", r.guest, 200)
}
