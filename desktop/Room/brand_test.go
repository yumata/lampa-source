package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomBrand(t *testing.T) {
	s := &service{key: token(), direct: true}
	for _, guests := range []bool{true, false} {
		h := s.handler(guests)
		for _, path := range []string{"/", "/favicon.ico", "/room.js", "/sound.js"} {
			r := httptest.NewRecorder()
			h.ServeHTTP(r, httptest.NewRequest(http.MethodGet, path, nil))
			if r.Code != http.StatusOK || r.Body.Len() == 0 {
				t.Fatalf("empty or missing %s, HTTP %d", path, r.Code)
			}
			if path == "/" && !strings.Contains(r.Body.String(), "<title>ISKRA") {
				t.Fatal("wrong title")
			}
			if !strings.Contains(r.Header().Get("Permissions-Policy"), "microphone=()") ||
				strings.Contains(r.Body.String(), "getUserMedia") {
				t.Fatalf("microphone must stay disabled on %s", path)
			}
			if path == "/favicon.ico" && (r.Header().Get("Content-Type") != "image/x-icon" || !strings.HasPrefix(r.Body.String(), "\x00\x00\x01\x00")) {
				t.Fatal("invalid icon")
			}
		}
	}
}
