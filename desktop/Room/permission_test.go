package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLocalSessionPermission(t *testing.T) {
	item := &MovieFile{State: "queued", Done: 54}
	l := &library{torrentsBlocked: true, Items: []*MovieFile{item}}
	w := httptest.NewRecorder()
	l.torrentAudio(w, httptest.NewRequest("GET", "/", nil), "voice/"+strings.Repeat("a", 40)+"/1.mp4")
	if w.Code != 503 {
		t.Fatal("audio proxy enabled without permission")
	}
	l.handle([]byte(`{"Cmd":"status"}`))
	if !l.torrentsBlocked {
		t.Fatal("status resumed transfers")
	}
	l.handle([]byte(`{"Cmd":"torOn","Endpoint":"http://127.0.0.1:18091"}`))
	if l.torrentsBlocked {
		t.Fatal("explicit permission ignored")
	}
	data, _ := json.Marshal(l)
	fresh := &library{torrentsBlocked: true}
	if json.Unmarshal(data, fresh) != nil || !fresh.torrentsBlocked {
		t.Fatal("permission persisted across restarts")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	item.State = "active"
	l.active, l.cancel = item, cancel
	l.handle([]byte(`{"Cmd":"torOff"}`))
	if !l.torrentsBlocked || ctx.Err() == nil || item.State != "queued" || item.Done != 54 {
		t.Fatal("disconnect did not preserve position")
	}
}
