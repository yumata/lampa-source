package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync"
	"time"
)

// One private directory per server. No room, file or torrent endpoints here.
type person struct {
	ID, Name, Avatar string
	Devices          map[string]bool
	Links            map[string]string
	Version          int
	Vault            string
	Share            json.RawMessage
}
type registry struct {
	ID    string
	Users map[string]*person
}
type ticket struct {
	Issuer, Kind string
	Until        time.Time
}
type circle struct {
	mu          sync.Mutex
	db          registry
	file, admin string
	tickets     map[string]ticket
	online      map[string]time.Time
	slots       chan struct{}
}
type requestClub struct {
	Action, Auth, Ticket, Name, Avatar, Target, Query, Kind, Vault, Server, PublicID string
	Version                                                                          int
	Share                                                                            json.RawMessage
}
type member struct {
	ID, Name, Avatar, Relation string
	Online                     bool
	Share                      json.RawMessage `json:",omitempty"`
}

func digestClub(key string) string { h := sha256.Sum256([]byte(key)); return hex.EncodeToString(h[:]) }
func openCircle(path, admin string) (*circle, error) {
	c := &circle{admin: admin, file: path, db: registry{ID: token(), Users: map[string]*person{}}, online: map[string]time.Time{}, tickets: map[string]ticket{}, slots: make(chan struct{}, 8)}
	b, err := os.ReadFile(path)
	if err == nil {
		if json.Unmarshal(b, &c.db) != nil || c.db.ID == "" || c.db.Users == nil {
			return nil, errors.New("не удалось прочитать базу профилей")
		}
	} else if !os.IsNotExist(err) {
		return nil, err
	} else if err = c.persist(); err != nil {
		return nil, err
	}
	return c, nil
}
func (c *circle) persist() error {
	b, e := json.Marshal(c.db)
	if e != nil {
		return e
	}
	if e = os.WriteFile(c.file+".tmp", b, 0600); e != nil {
		return e
	}
	return os.Rename(c.file+".tmp", c.file)
}
func (c *circle) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.URL.Path != "/club" {
		fail(w, 404)
		return
	}
	if origin := r.Header.Get("Origin"); origin != "" && origin != "http://localhost:8181" {
		fail(w, 403)
		return
	}
	w.Header().Set("Access-Control-Allow-Origin", "http://localhost:8181")
	w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	if r.Method == "OPTIONS" {
		w.WriteHeader(204)
		return
	}
	if r.Method != "POST" {
		fail(w, 405)
		return
	}
	select {
	case c.slots <- struct{}{}:
		defer func() { <-c.slots }()
	default:
		fail(w, 429)
		return
	}
	var q requestClub
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20)).Decode(&q) != nil {
		fail(w, 400)
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if q.Action == "hello" {
		jsonOut(w, map[string]string{"Server": c.db.ID})
		return
	}
	if q.Server != c.db.ID {
		fail(w, 412)
		return
	}
	now := time.Now()
	for k, p := range c.tickets {
		if now.After(p.Until) {
			delete(c.tickets, k)
		}
	}
	var u *person
	d := digestClub(q.Auth)
	for _, x := range c.db.Users {
		if x.Devices[d] {
			u = x
			break
		}
	}
	reply := map[string]any{"Server": c.db.ID}
	q.Name = strings.TrimSpace(q.Name)
	validName := q.Name != "" && len(q.Name) <= 160 && len(q.Avatar) <= 64
	var undo []byte
	save := func() { undo, _ = json.Marshal(c.db) }
	if q.Action == "join" {
		t, ok := c.tickets[q.Ticket]
		if equal(q.Ticket, c.admin) {
			t = ticket{Kind: "friend"}
			ok = true
		}
		if !ok || !validName {
			fail(w, 403)
			return
		}
		if t.Kind == "device" {
			u = c.db.Users[t.Issuer]
			if u == nil || len(u.Devices) >= 16 {
				fail(w, 409)
				return
			}
			save()
		} else {
			if len(c.db.Users) >= 128 {
				fail(w, 409)
				return
			}
			save()
			userID := digestClub(token())[:10]
			if raw, e := hex.DecodeString(q.PublicID); e == nil && len(raw) == 4 && c.db.Users[hex.EncodeToString(raw)] == nil {
				userID = hex.EncodeToString(raw)
			}
			u = &person{ID: userID, Name: q.Name, Avatar: q.Avatar, Devices: map[string]bool{}, Links: map[string]string{}}
			c.db.Users[u.ID] = u
			if issuer := c.db.Users[t.Issuer]; issuer != nil {
				u.Links[issuer.ID] = "sent"
				issuer.Links[u.ID] = "incoming"
			}
		}
		auth := token()
		u.Devices[digestClub(auth)] = true
		reply["Auth"] = auth
		delete(c.tickets, q.Ticket)
	}
	if u == nil {
		fail(w, 403)
		return
	}
	c.online[u.ID] = now
	switch q.Action {
	case "invite":
		if q.Kind != "friend" && q.Kind != "device" {
			fail(w, 400)
			return
		}
		for k, t := range c.tickets {
			if t.Issuer == u.ID && t.Kind == q.Kind {
				delete(c.tickets, k)
			}
		}
		code := token()
		c.tickets[code] = ticket{u.ID, q.Kind, now.Add(15 * time.Minute)}
		reply["Ticket"] = code
	case "connect", "accept", "remove":
		other := c.db.Users[q.Target]
		if other == nil || other == u {
			fail(w, 400)
			return
		}
		switch q.Action {
		case "connect":
			if u.Links[q.Target] != "" {
				fail(w, 409)
				return
			}
			save()
			u.Links[q.Target] = "sent"
			other.Links[u.ID] = "incoming"
		case "accept":
			if u.Links[q.Target] != "incoming" || other.Links[u.ID] != "sent" {
				fail(w, 403)
				return
			}
			save()
			u.Links[q.Target] = "friend"
			other.Links[u.ID] = "friend"
		case "remove":
			save()
			delete(u.Links, q.Target)
			delete(other.Links, u.ID)
		}
	case "publish":
		if len(q.Share) > 512<<10 {
			fail(w, 413)
			return
		}
		save()
		u.Share = q.Share
	case "push":
		if q.Version != u.Version {
			fail(w, 409)
			return
		}
		if !validName || len(q.Vault) < 24 || len(q.Vault) > 3<<20 {
			fail(w, 413)
			return
		}
		save()
		u.Name = q.Name
		u.Avatar = q.Avatar
		u.Vault = q.Vault
		u.Version++
	case "forget":
		save()
		delete(u.Devices, d)
		if len(u.Devices) == 0 {
			for _, other := range c.db.Users {
				delete(other.Links, u.ID)
			}
			delete(c.db.Users, u.ID)
		}
		for code, t := range c.tickets {
			if t.Issuer == u.ID {
				delete(c.tickets, code)
			}
		}
	case "revoke":
		save()
		u.Devices = map[string]bool{d: true}
		for code, t := range c.tickets {
			if t.Issuer == u.ID {
				delete(c.tickets, code)
			}
		}
	case "join", "poll", "search":
	default:
		fail(w, 400)
		return
	}
	if undo != nil {
		if c.persist() != nil {
			c.db = registry{}
			json.Unmarshal(undo, &c.db)
			fail(w, 507)
			return
		}
	}
	reply["ID"] = u.ID
	reply["Version"] = u.Version
	reply["Devices"] = len(u.Devices)
	reply["Published"] = len(u.Share) > 4
	if q.Action == "join" || q.Action == "poll" && q.Version != u.Version {
		reply["Vault"] = u.Vault
	}
	list := []member{}
	needle := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(q.Query)), "#")
	for _, other := range c.db.Users {
		rel := u.Links[other.ID]
		if other.ID == u.ID {
			continue
		}
		if q.Action == "search" {
			if needle == "" || (!strings.Contains(strings.ToLower(other.Name), needle) && !strings.HasPrefix(other.ID, needle)) {
				continue
			}
		} else if rel == "" {
			continue
		}
		m := member{ID: other.ID, Name: other.Name, Avatar: other.Avatar, Relation: rel, Online: rel == "friend" && now.Sub(c.online[other.ID]) < 45*time.Second}
		if rel == "friend" && q.Action == "poll" && q.Target == other.ID {
			m.Share = other.Share
		}
		list = append(list, m)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].ID < list[j].ID })
	reply["Members"] = list
	jsonOut(w, reply)
}

type clubHost struct {
	circle                 *circle
	local, address, status string
	stop                   context.CancelFunc
	generation             int
	lib                    *library
}

func (h *clubHost) report() {
	h.circle.mu.Lock()
	defer h.circle.mu.Unlock()
	h.lib.emit("club", map[string]string{"Local": h.local, "Address": h.address, "Status": h.status, "Admin": h.circle.admin, "Server": h.circle.db.ID})
}
func (h *clubHost) command(cmd string) {
	// Called while library.mu is held. Only the desktop pipe can start a tunnel.
	switch cmd {
	case "clubStart":
		if h.lib.testPort {
			h.status = "online"
			h.address = h.local
			h.report()
			return
		}
		if h.stop != nil {
			h.report()
			return
		}
		ctx, cancel := context.WithCancel(context.Background())
		h.stop = cancel
		h.generation++
		g := h.generation
		h.status = "starting"
		go func() {
			update := func(addr, phase string) {
				h.lib.mu.Lock()
				defer h.lib.mu.Unlock()
				if g == h.generation {
					h.address = addr
					h.status = phase
					h.report()
				}
			}
			for ctx.Err() == nil {
				serveTemporary(ctx, h.circle, func(url string) { update(url, "online") })
				if ctx.Err() != nil {
					return
				}
				update("", "retry")
				select {
				case <-ctx.Done():
					return
				case <-time.After(20 * time.Second):
				}
			}
		}()
	case "clubStop":
		if h.stop != nil {
			h.stop()
			h.stop = nil
		}
		h.generation++
		h.status = "off"
		h.address = ""
	}
	h.report()
}
func dedicatedClub(addr string) {
	key := os.Getenv("LAMPA_KEY")
	if len(key) < 32 {
		fmt.Fprintln(os.Stderr, "Set LAMPA_KEY using -new-key")
		os.Exit(1)
	}
	c, err := openCircle("friends.json", key)
	if err != nil {
		panic(err)
	}
	host, err := net.Listen("tcp", addr)
	if err != nil {
		panic(err)
	}
	if !host.Addr().(*net.TCPAddr).IP.IsLoopback() {
		host.Close()
		panic("use a local TLS reverse proxy")
	}
	io.WriteString(os.Stdout, "Club "+host.Addr().String()+"\n")
	serve(host, c)
}
