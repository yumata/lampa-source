package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestDesktopGuestBoundary(t *testing.T) {
	s := &service{key: token(), direct: true}
	local, public := s.handler(false), s.handler(true)
	call := func(h http.Handler, method, path, key, body string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		if key != "" {
			r.Header.Set("X-Room-Key", key)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s got %d, want %d", method, path, w.Code, want)
		}
		return w
	}
	page := call(public, "GET", "/", "", "", 200)
	if !strings.Contains(page.Body.String(), "data-guest-only") || !strings.Contains(page.Header().Get("Permissions-Policy"), "camera=()") || page.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Fatal("Missing guest constraints")
	}
	create := func() {
		call(local, "POST", "/create", s.key, `{"Stream":true,"Size":2048,"Type":"video/mp4","Duration":12}`, 200)
	}
	create()
	g, h := s.current.guest, s.current.host
	call(public, "POST", "/join", "", "", 403)
	call(public, "POST", "/join", token(), "", 410)
	reply := call(public, "POST", "/join", g, "", 200)
	if strings.Contains(reply.Body.String(), h) || strings.Contains(reply.Body.String(), s.key) || reply.Header().Get("Set-Cookie") != "" {
		t.Fatal("unexpected guest material")
	}
	for _, p := range []string{"/answer", "/update", "/end", "/create", "/next", "/chunk", "/club", "/saved/" + s.key + "/list"} {
		call(public, "POST", p, h, "", 403)
	}
	call(public, "GET", "/video", g, "", 403)
	call(public, "GET", "/saved/"+s.key+"/list", g, "", 405)
	call(public, "POST", "/state", g, "", 200)
	call(local, "POST", "/end", h, "", 204)
	call(public, "POST", "/join", g, "", 410)
	create()
	s.current.deadline = time.Now().Add(-time.Second)
	call(public, "POST", "/join", s.current.guest, "", 410)
}
