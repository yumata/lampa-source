package main

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/binary"
	"io"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"
)

func TestDeviceSite(t *testing.T) {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, f := range []string{"index.html", "session.js", "css/test.css", "plugins/user.js", "config.ini"} {
		w, err := zw.Create(f)
		if err != nil {
			t.Fatal(err)
		}
		io.WriteString(w, "file:"+f)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	var input bytes.Buffer
	binary.Write(&input, binary.LittleEndian, uint32(buf.Len()))
	input.Write(buf.Bytes())
	z, err := readDeviceAssets(&input)
	if err != nil {
		t.Fatal(err)
	}
	passed := 0
	pages := 0
	api := &deviceSite{slots: make(chan struct{}, 4), authority: "192.168.0.10:18765", network: netip.MustParsePrefix("192.168.0.0/24"), assets: z,
		onPage: func() { pages++ }, exchange: func(ctx context.Context, b []byte) ([]byte, error) {
			if bytes.ContainsAny(b, "\n\r") {
				t.Fatal("unexpected frame delimiter")
			}
			passed++
			return []byte("{\"known\":false}"), nil
		}}
	same := "http://" + api.authority
	call := func(method, path, origin, addr, body string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.RemoteAddr = addr + ":49152"
		if orig := r.Host; orig == "example.com" {
			r.Host = api.authority
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		r.Header.Set("Content-Type", "text/plain; charset=utf-8")
		w := httptest.NewRecorder()
		api.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s: got %d expected %d", method, path, w.Code, want)
		}
		return w
	}
	ip := "192.168.0.44"
	if w := call("GET", "/", "", ip, "", 200); w.Body.String() != "file:index.html" || w.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Fatal("missing app shell")
	}
	call("GET", "/session.js", "", "192.168.0.10", "", 200)
	call("GET", "/session.js", "", "192.168.10.44", "", 403)
	call("HEAD", "/session.js", "", ip, "", 200)
	if pages != 0 {
		t.Fatal("false remote page event")
	}
	if w := call("GET", "/session.js", "", ip, "", 200); !strings.Contains(w.Body.String(), "iskraHomeKind='pc'") || strings.Contains(w.Body.String(), "file:") {
		t.Fatal("desktop session exposed")
	}
	if pages != 1 {
		t.Fatal("missing remote page event")
	}
	call("GET", "/css/test.css?v=1", "", ip, "", 200)
	for _, p := range []string{"/plugins/user.js", "/config.ini", "/library.json", "/queue", "/server", "/stream", "/video", "/../index.html", "/%2e%2e/index.html", "//index.html"} {
		call("GET", p, "", ip, "", 404)
	}
	call("GET", "/", "", "192.168.1.5", "", 403)
	call("GET", "/", "", "203.0.113.10", "", 403)
	call("GET", "http://different.invalid/", "", ip, "", 403)
	call("GET", "/sync", same, ip, "", 405)
	call("POST", "/sync", "", ip, "{}", 403)
	call("POST", "/sync", "http://unknown.invalid", ip, "{}", 403)
	call("POST", "/sync", same, ip, "{}", 400)
	call("POST", "/sync", same, ip, strings.Repeat("a", maxDevicePacket+1), 413)
	if passed != 0 {
		t.Fatal("unexpected bridge call")
	}
	hello := "{\"hello\":true,\"id\":\"" + strings.Repeat("x", 44) + "\"}"
	for _, origin := range []string{same, "http://localhost:8181"} {
		call("OPTIONS", "/sync", origin, ip, "", 204)
		w := call("POST", "/sync", origin, ip, hello, 200)
		if w.Header().Get("Access-Control-Allow-Origin") != origin || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("invalid CORS")
		}
	}
	watch := strings.TrimSuffix(hello, "}") + `,"watch":"start"}`
	call("POST", "/sync", same, ip, watch, 200)
	call("POST", "/sync", same, ip, strings.Replace(watch, "start", "unknown", 1), 400)
	call("POST", "/sync", same, ip, strings.Replace(watch, "start", strings.Repeat("a", 32), 1), 200)
	call("POST", "/sync", same, ip, strings.Replace(watch, "start", strings.Repeat("a", 9000), 1), 400)
	if passed != 4 {
		t.Fatal("missing replies")
	}
	for _, addr := range []string{"0.0.0.0", "127.0.0.1", "::", "198.51.100.1", "169.254.1.1"} {
		if _, err := deviceNetwork(netip.MustParseAddr(addr), false); err == nil {
			t.Fatal("not a private LAN: " + addr)
		}
	}
}

func TestDevicePipeStopsOnDesktopExit(t *testing.T) {
	in, desktop := io.Pipe()
	out, feed := io.Pipe()
	defer in.Close()
	defer out.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	exchange := devicePipe(ctx, cancel, in, feed)
	go func() {
		if _, err := io.CopyN(io.Discard, out, 3); err != nil {
			return
		}
		io.WriteString(desktop, "{\"ok\":true}\n")
		desktop.Close()
	}()
	if answer, err := exchange(ctx, []byte("{}")); err != nil || string(answer) != "{\"ok\":true}" {
		t.Fatalf("%q %v", answer, err)
	}
	select {
	case <-ctx.Done():
	case <-time.After(2 * time.Second):
		t.Fatal("outlived desktop")
	}
}

func TestDeviceAssetLimit(t *testing.T) {
	for _, input := range [][]byte{{}, {1, 0, 0, 0}, {0xff, 0xff, 0xff, 0xff}} {
		if _, err := readDeviceAssets(bytes.NewReader(input)); err == nil {
			t.Fatal("accepted invalid archive")
		}
	}
}
