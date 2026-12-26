package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestPrivateDirectory(t *testing.T) {
	file := filepath.Join(t.TempDir(), "friends.json")
	admin := token()
	c, err := openCircle(file, admin)
	if err != nil {
		t.Fatal(err)
	}
	do := func(q requestClub, status int) map[string]any {
		q.Server = c.db.ID
		b, _ := json.Marshal(q)
		rec := httptest.NewRecorder()
		c.ServeHTTP(rec, httptest.NewRequest("POST", "/club", bytes.NewReader(b)))
		if rec.Code != status {
			t.Fatalf("%s got %d want %d", q.Action, rec.Code, status)
		}
		var out map[string]any
		if status == 200 {
			if json.Unmarshal(rec.Body.Bytes(), &out) != nil {
				t.Fatal("bad response")
			}
		}
		return out
	}
	do(requestClub{Action: "poll"}, 403)
	a := do(requestClub{Action: "join", Ticket: admin, Name: "Первый"}, 200)
	auth := a["Auth"].(string)
	aid := a["ID"].(string)
	invite := func(kind string) string {
		return do(requestClub{Action: "invite", Kind: kind, Auth: auth}, 200)["Ticket"].(string)
	}
	expired := invite("friend")
	c.tickets[expired] = ticket{aid, "friend", time.Now().Add(-time.Second)}
	do(requestClub{Action: "join", Ticket: expired, Name: "Late"}, 403)
	code := invite("friend")
	b := do(requestClub{Action: "join", Ticket: code, Name: "Второй"}, 200)
	do(requestClub{Action: "join", Ticket: code, Name: "Third"}, 403)
	if b["ID"] == aid {
		t.Fatal("friend joined same account")
	}
	other := b["Auth"].(string)
	bid := b["ID"].(string)
	do(requestClub{Action: "accept", Auth: other, Target: aid}, 403)
	do(requestClub{Action: "publish", Auth: auth, Share: json.RawMessage("123")}, 200)
	check := func(visible bool) {
		r := do(requestClub{Action: "poll", Auth: other, Target: aid}, 200)
		if r["Vault"] != nil {
			t.Fatal("friend received vault")
		}
		m := r["Members"].([]any)[0].(map[string]any)
		if (m["Share"] != nil) != visible {
			t.Fatal("share permissions")
		}
	}
	check(false)
	do(requestClub{Action: "accept", Auth: auth, Target: bid}, 200)
	check(true)
	do(requestClub{Action: "publish", Auth: auth, Share: json.RawMessage("null")}, 200)
	check(false)
	result := do(requestClub{Action: "search", Auth: other, Query: "пеРв"}, 200)
	if len(result["Members"].([]any)) != 1 {
		t.Fatal("case fold")
	}
	vault := strings.Repeat("v", 120)
	do(requestClub{Action: "push", Auth: auth, Vault: vault, Name: "Первый"}, 200)
	do(requestClub{Action: "push", Auth: auth, Vault: vault, Name: "conflict"}, 409)
	pair := invite("device")
	device := do(requestClub{Action: "join", Ticket: pair, Name: "Test"}, 200)
	if device["Vault"] != vault || device["ID"] != aid {
		t.Fatal("device pairing")
	}
	do(requestClub{Action: "join", Ticket: pair, Name: "Replay"}, 403)
	c, err = openCircle(file, token())
	if err != nil {
		t.Fatal(err)
	}
	check(false)
	do(requestClub{Action: "poll", Auth: device["Auth"].(string)}, 200)
	do(requestClub{Action: "revoke", Auth: auth}, 200)
	do(requestClub{Action: "poll", Auth: device["Auth"].(string)}, 403)
	do(requestClub{Action: "remove", Auth: auth, Target: bid}, 200)
	do(requestClub{Action: "connect", Auth: other, Target: aid}, 200)
	do(requestClub{Action: "forget", Auth: other}, 200)
	if len(c.db.Users[aid].Links) > 0 {
		t.Fatal("stale relation")
	}
}
