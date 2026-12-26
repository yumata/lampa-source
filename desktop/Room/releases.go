package main

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// Carry only public announce endpoints from a release. Ignore passkeys,
// webseeds, nested URLs, local addresses and arbitrary tracker hosts.
var knownAnnounce = map[string]bool{
	"tracker.opentrackr.org": true, "tracker.torrent.eu.org": true, "open.stealth.si": true,
	"tracker.openbittorrent.com": true, "tracker.dler.org": true, "tracker.moeking.me": true,
	"tracker.tiny-vps.com": true, "tracker.internetwarriors.net": true, "opentor.org": true,
	"explodie.org": true, "tracker.bittor.pw": true, "tracker2.itzmx.com": true,
	"tracker.torrust-demo.com": true, "tracker.cyberia.is": true, "tracker-udp.gbitt.info": true,
}

func publicTrackers(link, hash string) []string {
	if len(link) > 8192 || len(hash) != 40 {
		return nil
	}
	u, err := url.Parse(link)
	if err != nil || u.Scheme != "magnet" || !strings.EqualFold(u.Query().Get("xt"), "urn:btih:"+hash) {
		return nil
	}
	var out []string
	seen := map[string]bool{}
	for _, tr := range u.Query()["tr"] {
		if len(out) >= 12 {
			break
		}
		if len(tr) > 170 || seen[tr] {
			continue
		}
		a, e := url.Parse(tr)
		if e != nil || !knownAnnounce[strings.ToLower(a.Hostname())] || a.User != nil || a.RawQuery != "" || a.Fragment != "" || a.RawPath != "" || a.Path != "/announce" && a.Path != "/announce/" {
			continue
		}
		if a.Scheme != "udp" && a.Scheme != "https" && a.Scheme != "http" {
			continue
		}
		seen[tr] = true
		out = append(out, tr)
	}
	return out
}
func publicMagnet(hash string, trackers []string) string {
	magnet := "magnet:?xt=urn:btih:" + hash
	for _, tr := range trackers {
		magnet += "&tr=" + url.QueryEscape(tr)
	}
	return magnet
}

// The old partial remains attached to its own hash. Never append bytes
// from a different encode to a partially downloaded file.
func (l *library) switchRelease(old *MovieFile, next Selection) bool {
	if old == nil || old.Kind == "tv" || old.State == "ready" || old.State == "choose" || next.Key != old.Key || len(next.Hash) != 40 || !magnetHash.MatchString(next.Hash) || strings.EqualFold(next.Hash, old.Hash) || next.Index < 0 || len(next.Label) > 1000 {
		return false
	}
	next.Hash = strings.ToLower(next.Hash)
	var target *MovieFile
	for _, m := range l.Items {
		if m.Key != old.Key || m == old {
			continue
		}
		if strings.EqualFold(m.Hash, next.Hash) {
			target = m
		}
		if m.State != "paused" && m.State != "error" {
			return false
		}
	}
	if target == nil {
		picked := old.Selection
		picked.Hash, picked.Label, picked.Index = next.Hash, next.Label, next.Index
		picked.Trackers = publicTrackers(next.Magnet, next.Hash)
		picked.Magnet = ""
		target = &MovieFile{ID: token()[:16], Selection: picked, Dir: old.Dir}
	} else {
		for i, m := range l.Items {
			if m == target {
				l.Items = append(l.Items[:i], l.Items[i+1:]...)
				break
			}
		}
	}
	target.Groups, target.Order = old.Groups, old.Order
	old.Groups, old.Order = nil, nil
	old.State, old.Note, old.Speed = "paused", "Сохранено при смене раздачи", 0
	if l.active == old && l.cancel != nil {
		l.cancel()
	}
	target.State, target.Note, target.Speed = "queued", "", 0
	l.Items = append([]*MovieFile{target}, l.Items...)
	return true
}

// Measure the local HTTP and storage path independently from remote peers.
// Use the active item's directory, even if the default was changed later.
func measureLocal(base, dir string) (int64, error) {
	const size = 32 << 20
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	if dir == "" {
		return 0, errors.New("Выберите папку для скачивания")
	}
	tmp, err := os.CreateTemp(dir, ".iskra-speed-*.tmp")
	if err != nil {
		return 0, errors.New("Нет доступа к папке загрузки")
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()
	req, err := http.NewRequestWithContext(ctx, "GET", base+"/download/32", nil)
	if err != nil {
		return 0, err
	}
	start := time.Now()
	res, err := libClient.Do(req)
	if err != nil {
		return 0, errors.New("TorrServer не отвечает")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return 0, errors.New("Этот TorrServer не поддерживает тест")
	}
	n, err := io.CopyN(tmp, res.Body, size)
	if err != nil || n != size || tmp.Sync() != nil {
		return 0, errors.New("Не удалось записать 32 МБ из TorrServer на диск")
	}
	return int64(float64(n) / time.Since(start).Seconds()), nil
}
func (l *library) measure() {
	if l.measuring {
		return
	}
	l.measuring = true
	dir := l.Folder
	if l.active != nil {
		dir = l.active.Dir
	}
	base := l.base
	go func() {
		speed, err := measureLocal(base, dir)
		l.mu.Lock()
		defer l.mu.Unlock()
		l.measuring = false
		msg := ""
		if err != nil {
			msg = err.Error()
		}
		l.emit("measured", map[string]any{"Speed": speed, "Message": msg})
	}()
}
