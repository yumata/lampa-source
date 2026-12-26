package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"regexp"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"
)

var httpsName = regexp.MustCompile("https://[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)+")

func verifyProvider(hostname string, remote net.Addr, key ssh.PublicKey) error {
	// Published by https://localhost.run/docs/security
	switch ssh.FingerprintSHA256(key) {
	case "SHA256:pG6qrBxubYfWa1Zadu/V0NUgjEDiBds/7e2xzte/QNM", "SHA256:FV8IMJ4IYjYUTnd6on7PqbRjaZf4c1EhhEBgeUdE94I":
		return nil
	}
	return errors.New("unexpected localhost.run server identity")
}

// serveTemporary only handles guest requests. No TCP port on the PC is forwarded.
func serveTemporary(ctx context.Context, h http.Handler, notify func(string)) error {
	d := net.Dialer{Timeout: 8 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", "localhost.run:22")
	if err != nil {
		return err
	}
	defer conn.Close()
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	defer stop()
	conn.SetDeadline(time.Now().Add(18 * time.Second))
	cc, channels, requests, err := ssh.NewClientConn(conn, "localhost.run:22", &ssh.ClientConfig{User: "nokey", HostKeyCallback: verifyProvider})
	if err != nil {
		return err
	}
	client := ssh.NewClient(cc, channels, requests)
	defer client.Close()
	l, err := client.Listen("tcp", "localhost:80")
	if err != nil {
		return fmt.Errorf("listen: %w", err)
	}
	defer l.Close()
	session, err := client.NewSession()
	if err != nil {
		return err
	}
	defer session.Close()
	pipe, err := session.StdoutPipe()
	if err != nil {
		return err
	}
	session.Stderr = io.Discard
	go func() { session.Start("--output json") }()
	conn.SetDeadline(time.Time{})
	names := make(chan string, 4)
	go func() {
		defer close(names)
		scan := bufio.NewScanner(pipe)
		for scan.Scan() {
			line := scan.Text()
			var event struct {
				Type string
				Data struct{ Address string }
			}
			if json.Unmarshal([]byte(line), &event) != nil || event.Type != "run.localhost.tunnel.registered" {
				continue
			}
			line = "https://" + strings.TrimPrefix(event.Data.Address, "https://")
			for _, candidate := range httpsName.FindAllString(line, -1) {
				if strings.HasSuffix(candidate, ".lhr.life") || strings.HasSuffix(candidate, ".localhost.run") || strings.HasSuffix(candidate, ".lhr.rocks") {
					select {
					case names <- candidate:
					case <-ctx.Done():
						return
					}
				}
			}
		}
	}()
	probe, answer := "/check-"+token(), token()
	mux := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == probe {
			w.Header().Set("Cache-Control", "no-store")
			io.WriteString(w, answer)
			return
		}
		h.ServeHTTP(w, r)
	})
	srv := http.Server{Handler: mux, ReadHeaderTimeout: 6 * time.Second, ReadTimeout: 35 * time.Second, IdleTimeout: 40 * time.Second, MaxHeaderBytes: 16384}
	defer srv.Close()
	defer conn.Close()
	ended := make(chan error, 1)
	go func() { ended <- srv.Serve(l) }()
	deadline := time.NewTimer(16 * time.Second)
	defer deadline.Stop()
	tick := time.NewTicker(18 * time.Second)
	defer tick.Stop()
	current := ""
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-deadline.C:
			return errors.New("no URL")
		case <-tick.C:
			conn.SetDeadline(time.Now().Add(9 * time.Second))
			_, _, err = client.SendRequest("keepalive@openssh.com", true, nil)
			conn.SetDeadline(time.Time{})
			if err != nil {
				return err
			}
		case err = <-ended:
			return err
		case url, ok := <-names:
			if !ok {
				return errors.New("session ended")
			}
			if current == url {
				continue
			}
			if !deadline.Stop() {
				select {
				case <-deadline.C:
				default:
				}
			}
			if !checkURL(ctx, url+probe, answer) {
				return errors.New("public URL unavailable")
			}
			current = url
			notify(current)
		}
	}
}
func checkURL(ctx context.Context, url, want string) bool {
	client := http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	for i := 0; i < 3; i++ {
		req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
		if err != nil {
			return false
		}
		resp, err := client.Do(req)
		if err == nil {
			data, _ := io.ReadAll(io.LimitReader(resp.Body, 128))
			resp.Body.Close()
			if resp.StatusCode == 200 && string(data) == want {
				return true
			}
		}
		select {
		case <-ctx.Done():
			return false
		case <-time.After(time.Second):
		}
	}
	return false
}

func (s *service) publishRoom(r *room) {
	delay := 3 * time.Second
	for r.ctx.Err() == nil {
		serveTemporary(r.ctx, s.handler(true), func(url string) {
			s.mu.Lock()
			r.publicURL = url
			r.retrying = false
			s.mu.Unlock()
			delay = 3 * time.Second
		})
		s.mu.Lock()
		r.publicURL = ""
		r.retrying = true
		s.mu.Unlock()
		select {
		case <-r.ctx.Done():
			return
		case <-time.After(delay):
		}
		delay = min(30*time.Second, delay*2)
	}
}
