package main

// A separate, opt-in listener for the browser on a phone. Its only data sources
// are the packaged web ZIP and a request/reply pipe to the current desktop tab.
import (
	"archive/zip"
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/netip"
	"os"
	"path"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

const devicePort = "18765"
const maxDevicePacket = 1500000

type deviceSite struct {
	slots     chan struct{}
	authority string
	network   netip.Prefix
	assets    *zip.Reader
	exchange  func(context.Context, []byte) ([]byte, error)
	onPage    func()
	lastPage  atomic.Int64
}

func deviceNetwork(addr netip.Addr, test bool) (netip.Prefix, error) {
	if addr.Is4() && (addr.IsPrivate() || test && addr.IsLoopback()) {
		list, err := net.InterfaceAddrs()
		if err != nil {
			return netip.Prefix{}, err
		}
		for _, local := range list {
			if prefix, e := netip.ParsePrefix(local.String()); e == nil && prefix.Addr() == addr {
				return prefix.Masked(), nil
			}
		}
	}
	return netip.Prefix{}, errors.New("choose a private local IPv4 address")
}

func (s *deviceSite) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Frame-Options", "DENY")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
	h.Set("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
	h.Set("Cache-Control", "no-store")
	remote, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil || !s.network.Contains(remote.Addr()) || (!remote.Addr().IsPrivate() && !remote.Addr().IsLoopback()) || r.Host != s.authority {
		fail(w, 403)
		return
	}
	if r.URL.Path == "/sync" {
		s.sync(w, r)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		fail(w, 405)
		return
	}
	name := strings.TrimPrefix(r.URL.Path, "/")
	if name == "" {
		name = "index.html"
	}
	if !fs.ValidPath(name) || strings.ContainsAny(name, "\\:\x00") {
		fail(w, 404)
		return
	}
	if name == "session.js" {
		// A page load is a diagnostic signal, never authorization. Ignore local self-checks.
		if r.Method == http.MethodGet && s.onPage != nil && (remote.Addr().IsLoopback() || remote.Addr().String()+":"+devicePort != s.authority) {
			now, prev := time.Now().Unix(), s.lastPage.Load()
			if now > prev && s.lastPage.CompareAndSwap(prev, now) {
				s.onPage()
			}
		}
		h.Set("Content-Type", "application/javascript; charset=utf-8")
		io.WriteString(w, "window.iskraPlatform='web';window.iskraHome=location.origin;window.iskraHomeKind='pc';")
		return
	}
	// No directory listing, filesystem access, user plugins, player or media routes.
	mime := deviceTypes[strings.ToLower(path.Ext(name))]
	if mime == "" || strings.HasPrefix(name, "plugins/") {
		fail(w, 404)
		return
	}
	f, err := s.assets.Open(name)
	if err != nil {
		fail(w, 404)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		fail(w, 404)
		return
	}
	h.Set("Content-Type", mime)
	h.Set("Content-Length", strconv.FormatInt(info.Size(), 10))
	h.Set("Cache-Control", "private, no-cache")
	if r.Method == http.MethodGet {
		io.Copy(w, f)
	}
}

var deviceTypes = map[string]string{
	".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
	".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
	".gif": "image/gif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
	".eot": "application/vnd.ms-fontobject", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav",
	".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8",
}

// Only the same-site web app and the other ISKRA shells can call the JSON bridge.
func (s *deviceSite) sync(w http.ResponseWriter, r *http.Request) {
	origin := r.Header.Get("Origin")
	if origin != "http://"+s.authority && origin != "http://localhost:8181" {
		fail(w, 403)
		return
	}
	w.Header().Set("Access-Control-Allow-Origin", origin)
	w.Header().Set("Vary", "Origin")
	if r.Method == http.MethodOptions {
		w.Header().Set("Access-Control-Allow-Methods", "POST")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Allow-Private-Network", "true")
		w.WriteHeader(204)
		return
	}
	if r.Method != http.MethodPost {
		fail(w, 405)
		return
	}
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	default:
		fail(w, 429)
		return
	}
	if r.ContentLength > maxDevicePacket {
		fail(w, 413)
		return
	}
	if strings.TrimSpace(strings.SplitN(r.Header.Get("Content-Type"), ";", 2)[0]) != "text/plain" {
		fail(w, 415)
		return
	}
	input, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxDevicePacket))
	if err != nil {
		fail(w, 400)
		return
	}
	var p struct {
		ID    string `json:"id"`
		Hello bool   `json:"hello,omitempty"`
		Nonce string `json:"nonce,omitempty"`
		Box   string `json:"box,omitempty"`
		Watch string `json:"watch,omitempty"`
	}
	if json.Unmarshal(input, &p) != nil || len(p.ID) != 44 || (!p.Hello && (len(p.Nonce) != 32 || len(p.Box) < 24)) || (p.Hello && (p.Nonce != "" || p.Box != "")) {
		fail(w, 400)
		return
	}
	if p.Watch != "" && (len(input) > 8192 || (p.Watch != "start" && (!p.Hello || len(p.Watch) != 32))) {
		fail(w, 400)
		return
	}
	data, _ := json.Marshal(p)
	if len(data) > maxDevicePacket {
		fail(w, 413)
		return
	}
	result, err := s.exchange(r.Context(), data)
	if err != nil {
		fail(w, 503)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Write(result)
}

func readDeviceAssets(pipe io.Reader) (*zip.Reader, error) {
	var length uint32
	if binary.Read(pipe, binary.LittleEndian, &length) != nil || length == 0 || length > 64<<20 {
		return nil, errors.New("invalid asset archive")
	}
	data := make([]byte, length)
	if _, err := io.ReadFull(pipe, data); err != nil {
		return nil, err
	}
	return zip.NewReader(bytes.NewReader(data), int64(length))
}

// One outstanding request per desktop tab. Always drain its reply before
// accepting the next request, even when the previous browser went away.
func devicePipe(ctx context.Context, cancel context.CancelFunc, in io.Reader, out io.Writer) func(context.Context, []byte) ([]byte, error) {
	replies := make(chan []byte)
	go func() {
		defer cancel()
		scan := bufio.NewScanner(in)
		scan.Buffer(make([]byte, 4096), 2*maxDevicePacket)
		for scan.Scan() {
			if !json.Valid(scan.Bytes()) {
				return
			}
			reply := bytes.Clone(scan.Bytes())
			select {
			case replies <- reply:
			case <-ctx.Done():
				return
			}
		}
	}()
	slot := make(chan struct{}, 1)
	return func(client context.Context, request []byte) ([]byte, error) {
		select {
		case slot <- struct{}{}:
		case <-client.Done():
			return nil, client.Err()
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		defer func() { <-slot }()
		if _, err := out.Write(append(request, '\n')); err != nil {
			cancel()
			return nil, err
		}
		select {
		case response := <-replies:
			return response, nil
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(15 * time.Second):
			cancel()
			return nil, context.DeadlineExceeded
		}
	}
}

func devicesMain(ip string, test bool) error {
	addr, err := netip.ParseAddr(ip)
	if err != nil {
		return err
	}
	netmask, err := deviceNetwork(addr, test)
	if err != nil {
		return err
	}
	assets, err := readDeviceAssets(os.Stdin)
	if err != nil {
		return err
	}
	authority := net.JoinHostPort(addr.String(), devicePort)
	listener, err := net.Listen("tcp4", authority)
	if err != nil {
		fmt.Fprintln(os.Stdout, "bind-failed")
		return err
	}
	defer listener.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	site := &deviceSite{
		slots: make(chan struct{}, 4), authority: authority, network: netmask, assets: assets,
		exchange: devicePipe(ctx, cancel, os.Stdin, os.Stdout),
		onPage:   func() { fmt.Fprintln(os.Stdout, "page") },
	}
	server := &http.Server{Handler: site, ReadHeaderTimeout: 4 * time.Second, ReadTimeout: 12 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 15 * time.Second, MaxHeaderBytes: 16384}
	go func() { <-ctx.Done(); server.Close() }()
	fmt.Fprintln(os.Stdout, "ready")
	err = server.Serve(listener)
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}
