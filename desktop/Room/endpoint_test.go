package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSelectedEndpoint(t *testing.T) {
	for _, raw := range []string{"http://127.0.0.1:8091", "https://media.example", "http://[::1]:9000"} {
		if !validEndpoint(raw) {
			t.Fatal(raw)
		}
	}
	for _, raw := range []string{"", "file:///tmp/1", "http://me:pass@localhost:8090", "http://localhost:0", "http://example.com:70000", "http://example.com/path", "https://example.com?auth=123", "https://example.com#1", "http://:"} {
		if validEndpoint(raw) {
			t.Fatal(raw)
		}
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/settings" || r.Method != "POST" {
			t.Errorf("unexpected request %s %s", r.Method, r.URL)
		}
		fmt.Fprint(w, `{"CacheSize":124}`)
	}))
	defer server.Close()
	l := &library{torrentsBlocked: true}
	l.handle([]byte(`{"Cmd":"torOn"}`))
	if l.serverBase() != "" || !l.torrentsBlocked {
		t.Fatal("default connection")
	}
	l.handle([]byte(fmt.Sprintf(`{"Cmd":"torOn","Endpoint":%q}`, server.URL)))
	var data struct{ CacheSize int }
	if err := l.call(context.Background(), "/settings", map[string]string{"action": "get"}, &data); err != nil || data.CacheSize != 124 {
		t.Fatal("did not reach selected endpoint", err)
	}
	l.handle([]byte(`{"Cmd":"torOff"}`))
	if l.serverBase() != "" {
		t.Fatal("connection survived disconnection")
	}
	l.handle([]byte(`{"Cmd":"torOn","Endpoint":"https://second.example"}`))
	if l.serverBase() != "https://second.example" {
		t.Fatal("next session was not updated")
	}
}
