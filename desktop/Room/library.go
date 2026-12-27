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
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Selection struct {
	Smart                                                 bool     `json:",omitempty"`
	Magnet                                                string   `json:",omitempty"`
	Trackers                                              []string `json:",omitempty"`
	Key, Title, Original, Year, Poster, Hash, Label, Kind string
	Index                                                 int
}
type MovieFile struct {
	NextIndex int       `json:",omitempty"`
	NextLabel string    `json:",omitempty"`
	Choices   []torFile `json:",omitempty"`
	Selection
	ID, Dir, Name, State, Note string
	Groups                     []string
	Order                      map[string]int `json:",omitempty"`
	Total, Done, Speed         int64
}
type library struct {
	// Session permission comes from the native pipe and is never persisted.
	torrentsBlocked bool
	testPort        bool
	measuring       bool
	club            *clubHost
	Folder          string
	Items           []*MovieFile
	mu              sync.Mutex
	active          *MovieFile
	cancel          context.CancelFunc
	closing         bool
	base, origin    string
}
type instruction struct {
	Cmd, ID, Group, Path, Request string
	Endpoint                      string
	Rows                          []Selection
}

var videoExt = regexp.MustCompile("(?i)\\.(mp4|m4v|mkv|webm|mov|avi|ts|m2ts)$")
var magnetHash = regexp.MustCompile("(?i)^(?:magnet:\\?xt=urn:btih:)?([a-f0-9]{40})(?:&|$)")
var validKey = regexp.MustCompile("^(movie|tv)_[0-9]{1,14}$")
var validID = regexp.MustCompile("^[A-Za-z0-9_-]{16}$")
var unsafeName = regexp.MustCompile("[\\x00-\\x1f<>:\"/\\\\|?*]+")
var cleanText = regexp.MustCompile("[^\\pL\\pN]+")
var libClient = &http.Client{Transport: &http.Transport{Proxy: nil, ResponseHeaderTimeout: 50 * time.Second}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func normalized(s string) string {
	return strings.TrimSpace(cleanText.ReplaceAllString(strings.ToLower(strings.ReplaceAll(s, "ё", "е")), " "))
}
func (m *MovieFile) path() string {
	if !validID.MatchString(m.ID) || !filepath.IsAbs(m.Dir) || filepath.Base(m.Name) != m.Name || !strings.Contains(m.Name, " ["+m.ID+"]") || !videoExt.MatchString(m.Name) {
		return ""
	}
	return filepath.Join(m.Dir, m.Name)
}
func (m *MovieFile) available() bool {
	if m.State != "ready" || m.Total <= 0 {
		return false
	}
	info, err := os.Lstat(m.path())
	return err == nil && info.Mode().IsRegular() && info.Size() == m.Total
}
func (l *library) save() error {
	b, err := json.Marshal(l)
	if err != nil {
		return err
	}
	if err = os.WriteFile("library.tmp", b, 0600); err != nil {
		return err
	}
	return os.Rename("library.tmp", "library.json")
}
func (l *library) emit(event string, extra any) {
	json.NewEncoder(os.Stdout).Encode(map[string]any{"library": event, "data": extra})
}
func (l *library) sync() {
	if err := l.save(); err != nil {
		l.emit("error", "Не удалось сохранить очередь")
	}
	l.emit("state", l)
}
func (l *library) change(f *MovieFile, state, note string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if f.State == "paused" || f.State == "queued" {
		return
	}
	f.State = state
	f.Note = note
	l.sync()
}

// The native pipe supplies the selected HTTP origin, never a URL from a playlist.
func validEndpoint(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || raw != u.Scheme+"://"+u.Host {
		return false
	}
	if p := u.Port(); p != "" {
		n, err := strconv.Atoi(p)
		if err != nil || n <= 0 || n > 65535 {
			return false
		}
	}
	return !strings.HasSuffix(u.Host, ":")
}
func (l *library) serverBase() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.torrentsBlocked {
		return ""
	}
	return l.base
}

func (l *library) handle(b []byte) {
	var c instruction
	if json.Unmarshal(b, &c) != nil {
		return
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	var f *MovieFile
	var i int
	for n, x := range l.Items {
		if x.ID == c.ID {
			f = x
			i = n
			break
		}
	}
	switch c.Cmd {
	case "torOn", "torOff":
		if c.Cmd == "torOn" {
			if !l.torrentsBlocked {
				return
			}
			if c.Endpoint != "" {
				if !validEndpoint(c.Endpoint) {
					l.emit("error", "Некорректный адрес Server")
					return
				}
				l.base = c.Endpoint
			} else if !l.testPort {
				return
			}
		}
		l.torrentsBlocked = c.Cmd == "torOff"
		if l.torrentsBlocked && l.active != nil && l.active.State != "paused" {
			l.active.State, l.active.Note, l.active.Speed = "queued", "", 0
			l.cancel()
		}
		l.emit("state", l)
		return
	case "clubInfo", "clubStart", "clubStop":
		if l.club != nil {
			l.club.command(c.Cmd)
		} else {
			l.emit("error", "Локальный сервер друзей недоступен")
		}
		return
	case "measure":
		if !l.torrentsBlocked {
			l.measure()
		}
		return
	case "status":
		l.emit("audioBase", l.origin+"voice/")
		l.emit("state", l)
		return
	case "folder":
		if !filepath.IsAbs(c.Path) {
			return
		}
		l.Folder = c.Path
	case "switchSource":
		if len(c.Rows) != 1 || !l.switchRelease(f, c.Rows[0]) {
			l.emit("error", "Не удалось сменить раздачу. Проверьте состояние очереди.")
			return
		}
	case "smart":
		if f == nil || f.Kind != "tv" || f.NextIndex <= 0 || f.State != "ready" {
			return
		}
		f.Smart = !f.Smart
	case "episodes":
		if f == nil || f.State != "choose" || len(c.Rows) < 1 || len(c.Rows) > len(f.Choices) {
			return
		}
		available := map[int]torFile{}
		for _, file := range f.Choices {
			available[file.ID] = file
		}
		for k, row := range c.Rows {
			file, ok := available[row.Index]
			if !ok {
				return
			}
			delete(available, row.Index)
			c.Rows[k] = f.Selection
			c.Rows[k].Smart = row.Smart && len(c.Rows) == 1 && f.Kind == "tv"
			c.Rows[k].Index = file.ID
			c.Rows[k].Label = filepath.Base(file.Path)
		}
		l.Items = append(l.Items[:i], l.Items[i+1:]...)
		fallthrough
	case "add":
		if l.Folder == "" || len(c.Rows) > 1500 {
			return
		}
		for position, s := range c.Rows {
			s.Smart = s.Smart && s.Kind == "tv" && s.Index > 0 && len(c.Rows) == 1
			if c.Cmd == "add" {
				s.Trackers = publicTrackers(s.Magnet, s.Hash)
				s.Magnet = ""
			}
			if !validKey.MatchString(s.Key) || len(s.Title) > 600 || s.Title == "" {
				continue
			}
			if s.Hash != "" && !magnetHash.MatchString(s.Hash) {
				continue
			}
			var item *MovieFile
			for _, x := range l.Items {
				if x.Key == s.Key && (s.Hash == "" || (x.Hash == "" && x.State == "error" && x.Done == 0) || x.Index == s.Index && x.Hash == s.Hash || s.Kind != "tv") {
					item = x
					break
				}
			}
			if item == nil {
				item = &MovieFile{Selection: s, ID: token()[:16], Dir: l.Folder, State: "queued"}
				l.Items = append(l.Items, item)
			} else if item.State == "error" && s.Hash != "" && item.Done == 0 {
				item.Selection = s
				item.Choices = nil
				item.State = "queued"
				item.Name = ""
				item.Total = 0
				item.Speed = 0
				item.Note = ""
			}
			if c.Group != "" {
				found := false
				for _, g := range item.Groups {
					if g == c.Group {
						found = true
					}
				}
				if item.Order == nil {
					item.Order = make(map[string]int)
				}
				item.Order[c.Group] = position
				if !found {
					item.Groups = append(item.Groups, c.Group)
				}
			}
		}
	case "pause":
		if f == nil || f.State == "ready" {
			return
		}
		f.State = "paused"
		f.Note = ""
		f.Speed = 0
		if f == l.active {
			l.cancel()
		}
	case "resume":
		if f == nil || f.State == "ready" || f.State != "error" && f.State != "paused" {
			return
		}
		f.State = "queued"
		f.Note = ""
	case "first":
		if f == nil || f == l.active {
			return
		}
		copy(l.Items[1:i+1], l.Items[:i])
		l.Items[0] = f
	case "remove":
		if f == nil {
			return
		}
		if f == l.active {
			l.emit("error", "Сначала поставьте загрузку на паузу")
			return
		}
		path := f.path()
		if path != "" {
			if f.State != "ready" {
				path += ".part"
			}
			if info, err := os.Lstat(path); err == nil {
				if !info.Mode().IsRegular() || f.State == "ready" && info.Size() != f.Total || os.Remove(path) != nil {
					l.emit("error", "Не удалось удалить файл. Закройте плеер и проверьте файл.")
					return
				}
			} else if !os.IsNotExist(err) {
				l.emit("error", "Папка недоступна")
				return
			}
		}
		l.Items = append(l.Items[:i], l.Items[i+1:]...)
	case "roomAppend":
		if f != nil && f.available() {
			l.emit("roomAppend", []string{f.path()})
		}
		return
	case "play", "room", "vlc":
		var paths []string
		ordered := append([]*MovieFile(nil), l.Items...)
		if c.Group != "" {
			sort.SliceStable(ordered, func(i, j int) bool { return ordered[i].Order[c.Group] < ordered[j].Order[c.Group] })
		}
		for _, x := range ordered {
			if x == f && c.Group == "" || c.Group != "" && hasGroup(x, c.Group) {
				if !x.available() {
					l.emit("error", "Файл ещё не готов или перемещён")
					return
				}
				paths = append(paths, x.path())
			}
		}
		if len(paths) == 0 {
			return
		}
		if c.Group == "" && f != nil && l.queueNext(f) {
			l.sync()
		}
		if c.Cmd == "vlc" && f != nil && c.Group == "" {
			l.emit("vlc", paths[0])
		} else if c.Cmd == "room" {
			l.emit("room", paths)
		} else if f != nil {
			l.emit("play", map[string]string{"URL": l.origin + f.ID + filepath.Ext(f.Name), "Key": f.Key, "Title": f.Title})
		}
		return
	default:
		return
	}
	l.sync()
}
func hasGroup(m *MovieFile, g string) bool {
	for _, v := range m.Groups {
		if g == v {
			return true
		}
	}
	return false
}
func (l *library) call(ctx context.Context, path string, params any, out any) error {
	ctx, cancel := context.WithTimeout(ctx, 18*time.Second)
	defer cancel()
	method := "GET"
	var body io.Reader
	if params != nil {
		b, _ := json.Marshal(params)
		body = strings.NewReader(string(b))
		method = "POST"
	}
	req, err := http.NewRequestWithContext(ctx, method, l.serverBase()+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := libClient.Do(req)
	if err != nil {
		return errOffline
	}
	defer res.Body.Close()
	if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 12<<20)).Decode(out) != nil {
		return errors.New("Server не вернул данные о раздаче")
	}
	return nil
}

type release struct {
	Title, Magnet, Link, Hash string
	Seed                      any
}

func (l *library) lookup(ctx context.Context, s Selection) (string, error) {
	return l.findRelease(ctx, &s)
}
func (l *library) findRelease(ctx context.Context, s *Selection) (string, error) {
	if match := magnetHash.FindStringSubmatch(s.Hash); match != nil {
		return match[1], nil
	}
	if s.Kind == "tv" || len(s.Year) != 4 {
		return "", errors.New("Выберите раздачу и серию вручную")
	}
	for _, query := range []string{s.Title, s.Original} {
		if query == "" {
			continue
		}
		var rows []release
		if err := l.call(ctx, "/search/?query="+url.QueryEscape(query), nil, &rows); err != nil {
			return "", err
		}
		score := -1
		best := ""
		for _, row := range rows {
			lower := strings.ToLower(row.Title)
			t := normalized(lower)
			if !strings.Contains(" "+t+" ", " "+s.Year+" ") {
				continue
			}
			if normalized(query) == "" || !strings.HasPrefix(t+" ", normalized(query)+" ") {
				continue
			}
			if strings.Contains(lower, "сезон") || strings.Contains(lower, "2160") || strings.Contains(lower, "camrip") || strings.Contains(lower, "hevc") || strings.Contains(lower, "x265") {
				continue
			}
			link := row.Magnet
			if link == "" {
				link = row.Link
			}
			match := magnetHash.FindStringSubmatch(link)
			if match == nil {
				match = magnetHash.FindStringSubmatch(row.Hash)
			}
			if match == nil {
				continue
			}
			seed, _ := strconv.Atoi(fmt.Sprint(row.Seed))
			if seed < 1 {
				continue
			}
			n := min(1000, seed)
			if strings.Contains(lower, "1080") {
				n += 1050
			}
			if n > score {
				score = n
				best = match[1]
				s.Trackers = publicTrackers(link, best)
			}
		}
		if best != "" {
			return best, nil
		}
	}
	return "", errors.New("Нет подходящего совпадения по названию и году. Выберите источник")
}

type torFile struct {
	ID     int
	Path   string
	Length int64
}
type torrentData struct {
	Hash  string
	Files []torFile `json:"file_stats"`
}

func (l *library) download(ctx context.Context, m *MovieFile) error {
	selected := m.Selection
	hash, err := l.findRelease(ctx, &selected)
	if err != nil {
		return err
	}
	l.mu.Lock()
	m.Hash = strings.ToLower(hash)
	m.Trackers = selected.Trackers
	l.mu.Unlock()
	l.change(m, "metadata", "Ищем участников и список файлов")
	var d torrentData
	if err = l.call(ctx, "/torrents", map[string]any{"action": "add", "link": publicMagnet(hash, selected.Trackers), "save_to_db": false, "title": m.Title}, &d); err != nil {
		return err
	}
	for n := 0; len(d.Files) == 0 && n < 42; n++ {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Second):
		}
		if err = l.call(ctx, "/torrents", map[string]string{"action": "get", "hash": hash}, &d); err != nil {
			return err
		}
	}
	sort.Slice(d.Files, func(i, j int) bool { return d.Files[i].Length > d.Files[j].Length })
	if m.Index == 0 && m.Kind == "tv" {
		files := []torFile{}
		for _, x := range d.Files {
			if x.Length > 0 && x.ID > 0 && videoExt.MatchString(x.Path) && !strings.Contains(strings.ToLower(x.Path), "sample/") {
				x.Path = filepath.Base(x.Path)
				files = append(files, x)
			}
		}
		if len(files) > 1500 {
			return errors.New("Слишком много серий в раздаче")
		}
		if len(files) > 1 {
			sort.SliceStable(files, func(i, j int) bool { return files[i].ID < files[j].ID })
			l.mu.Lock()
			if m.State != "paused" && ctx.Err() == nil {
				m.State = "choose"
				m.Note = "Выберите серию или весь сезон"
				m.Choices = files
			}
			l.mu.Unlock()
			return errSelectEpisode
		}
	}
	var file torFile
	for _, x := range d.Files {
		if videoExt.MatchString(x.Path) && (m.Index == 0 || x.ID == m.Index) && !strings.Contains(strings.ToLower(x.Path), "sample/") {
			file = x
			break
		}
	}
	if file.Length <= 0 {
		return errors.New("Не найден подходящий видеофайл. Смените источник")
	}
	if m.Total > 0 && m.Total != file.Length {
		return errors.New("Изменился размер файла. Уберите задание и добавьте заново")
	}
	name := strings.TrimSpace(unsafeName.ReplaceAllString(m.Title, "_"))
	if len([]rune(name)) > 75 {
		name = string([]rune(name)[:75])
	}
	l.mu.Lock()
	m.Name = name + " [" + m.ID + "]" + strings.ToLower(filepath.Ext(file.Path))
	m.Total = file.Length
	m.Index = file.ID
	m.NextIndex, m.NextLabel = 0, ""
	if m.Kind == "tv" {
		m.Label = filepath.Base(file.Path)
		next := followingEpisode(file, d.Files)
		m.NextIndex, m.NextLabel = next.ID, filepath.Base(next.Path)
		if next.ID == 0 {
			m.Smart = false
			m.NextLabel = ""
		}
	}
	l.sync()
	l.mu.Unlock()
	dest := m.path()
	if dest == "" {
		return errors.New("Некорректное имя файла")
	}
	root, err := os.OpenRoot(m.Dir)
	if err != nil {
		return errors.New("Папка загрузки недоступна")
	}
	defer root.Close()
	if _, err = root.Lstat(m.Name); err == nil {
		return errors.New("Конечный файл уже существует")
	}
	partial := m.Name + ".part"
	if z, e := root.Lstat(partial); e == nil && !z.Mode().IsRegular() {
		return errors.New("Некорректный временный файл")
	}
	f, err := root.OpenFile(partial, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return errors.New("Не удалось создать файл в этой папке")
	}
	defer f.Close()
	start, err := f.Seek(0, io.SeekEnd)
	if err != nil || start > file.Length {
		return errors.New("Проверьте частичный файл")
	}
	l.mu.Lock()
	m.Done = start
	l.mu.Unlock()
	if start < file.Length {
		l.change(m, "buffer", "Ждём первые данные")
		src := fmt.Sprintf("%s/stream/%s?link=%s&index=%d&play", l.serverBase(), url.PathEscape(filepath.Base(file.Path)), hash, file.ID)
		req, _ := http.NewRequestWithContext(ctx, "GET", src, nil)
		if start > 0 {
			req.Header.Set("Range", fmt.Sprintf("bytes=%d-", start))
		}
		res, e := libClient.Do(req)
		if e != nil {
			return errNoPeers
		}
		defer res.Body.Close()
		if (res.StatusCode != 200 && res.StatusCode != 206) || (start > 0 && res.StatusCode != 206) || (res.StatusCode == 206 && !strings.HasPrefix(res.Header.Get("Content-Range"), fmt.Sprintf("bytes %d-", start))) || res.ContentLength >= 0 && res.ContentLength != file.Length-start {
			return errors.New("Сервер не подтвердил размер или позицию загрузки")
		}
		l.change(m, "active", "")
		last := time.Now()
		old := start
		total := start
		buf := make([]byte, 512*1024)
		watchdog := time.AfterFunc(60*time.Second, func() { res.Body.Close() })
		defer watchdog.Stop()
		for total < file.Length {
			n, e := res.Body.Read(buf)
			if n > 0 {
				watchdog.Reset(60 * time.Second)
				if int64(n) > file.Length-total {
					return errors.New("Некорректный размер потока")
				}
				if _, err = f.Write(buf[:n]); err != nil {
					return errors.New("Ошибка записи. Проверьте свободное место")
				}
				total += int64(n)
				if time.Since(last) > 600*time.Millisecond || total == file.Length {
					l.mu.Lock()
					m.Done = total
					speed := int64(float64(total-old) / time.Since(last).Seconds())
					if m.Speed == 0 {
						m.Speed = speed
					} else {
						m.Speed = (m.Speed*3 + speed) / 4
					}
					l.emit("progress", m)
					l.mu.Unlock()
					last = time.Now()
					old = total
				}
			}
			if ctx.Err() != nil {
				return ctx.Err()
			}
			if e != nil && total < file.Length {
				return errStalled
			}
		}
	}
	if f.Sync() != nil || f.Close() != nil {
		return errors.New("Не удалось записать видео на диск")
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err = root.Rename(partial, m.Name); err != nil {
		return errors.New("Не удалось завершить сохранение")
	}
	return nil
}

var legacyServerNames = strings.NewReplacer("TorrServer", "Server", "TorServer", "Server")
var errOffline = errors.New("Нет связи с Server")
var errNoPeers = errors.New("Нет данных от раздающих. Повторите позже")
var errStalled = errors.New("Передача прервана. Можно продолжить с сохранённой позиции")

func (l *library) transfer(ctx context.Context, m *MovieFile, delay time.Duration) error {
	for attempt := 0; ; attempt++ {
		err := l.download(ctx, m)
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if attempt >= 3 || (err != errOffline && err != errNoPeers && err != errStalled) {
			return err
		}
		l.mu.Lock()
		m.Speed = 0
		l.mu.Unlock()
		reason := "Обрыв потока"
		if err == errOffline {
			reason = "Server не ответил"
		} else if err == errNoPeers {
			reason = "Ждём раздающих"
		}
		l.change(m, "buffer", fmt.Sprintf("%s · переподключение %d/3 с сохранением прогресса", reason, attempt+1))
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(delay << attempt):
		}
	}
}

var errSelectEpisode = errors.New("waiting for episode selection")

func (l *library) work() {
	for {
		l.mu.Lock()
		if l.closing {
			l.mu.Unlock()
			return
		}
		for _, m := range l.Items {
			if !l.torrentsBlocked && m.State == "queued" {
				l.active = m
				break
			}
		}
		item := l.active
		if item == nil {
			l.mu.Unlock()
			time.Sleep(120 * time.Millisecond)
			continue
		}
		ctx, cancel := context.WithCancel(context.Background())
		l.cancel = cancel
		item.State = "search"
		item.Note = "Поиск источника"
		if item.Hash != "" {
			item.State = "metadata"
			item.Note = "Подключаемся к раздаче"
		}
		l.sync()
		l.mu.Unlock()
		err := l.transfer(ctx, item, 3*time.Second)
		l.mu.Lock()
		if err == nil {
			item.State = "ready"
			item.Note = ""
			item.Done = item.Total
		} else if err != errSelectEpisode && item.State != "paused" && item.State != "queued" {
			item.State = "error"
			item.Note = err.Error()
		}
		item.Speed = 0
		l.active = nil
		cancel()
		l.sync()
		l.mu.Unlock()
	}
}
func libraryMain(testPort bool) {
	l := &library{torrentsBlocked: true, testPort: testPort, Items: []*MovieFile{}}
	if testPort {
		l.base = "http://127.0.0.1:18090"
	}
	if b, e := os.ReadFile("library.json"); e == nil {
		if json.Unmarshal(b, l) != nil {
			l.emit("error", "Ошибка чтения library.json")
			return
		}
	}
	for _, m := range l.Items {
		// Upgrade status text saved by previous versions, leaving file names and paths intact.
		m.Note = legacyServerNames.Replace(m.Note)
		if m.State == "error" && m.Done > 0 && (m.Note == errOffline.Error() || m.Note == "Нет связи с локальным Server") {
			m.State = "queued"
			m.Note = ""
		}
		m.Speed = 0
		if m.State == "ready" && !m.available() {
			m.State = "error"
			m.Note = "Нет файла на диске. Проверьте папку или уберите задание"
		}
		if m.State != "ready" && m.State != "choose" && m.State != "paused" && m.State != "error" {
			m.State = "queued"
		}
		if m.State != "ready" && m.Total > 0 && m.path() != "" {
			if info, e := os.Lstat(m.path()); e == nil && info.Size() == m.Total && info.Mode().IsRegular() {
				m.State = "ready"
				m.Done = m.Total
			}
		}
	}
	host, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return
	}
	prefix := "/" + token() + "/"
	l.origin = "http://" + host.Addr().String() + prefix
	club, clubErr := openCircle("friends.json", token())
	if clubErr == nil {
		l.club = &clubHost{circle: club, local: "http://" + host.Addr().String(), lib: l, status: "off"}
	}
	go serve(host, http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if q.URL.Path == "/club" && clubErr == nil {
			club.ServeHTTP(w, q)
			return
		}
		if !strings.HasPrefix(q.URL.Path, prefix) || q.Method != "GET" && q.Method != "HEAD" {
			fail(w, 404)
			return
		}
		id := strings.TrimPrefix(q.URL.Path, prefix)
		if strings.HasPrefix(id, "voice/") {
			w.Header().Set("Access-Control-Allow-Origin", "http://localhost:8181")
			l.torrentAudio(w, q, id)
			return
		}
		if q.URL.Query().Get("iskra") == "segments" {
			w.Header().Set("Access-Control-Allow-Origin", "http://localhost:8181")
			l.segmentRoute(w, q, id)
			return
		}
		l.mu.Lock()
		path := ""
		for _, m := range l.Items {
			if m.ID+filepath.Ext(m.Name) == id && m.available() {
				path = m.path()
				break
			}
		}
		l.mu.Unlock()
		if path == "" {
			fail(w, 404)
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", "http://localhost:8181")
		if !audioRoute(w, q, path) {
			http.ServeFile(w, q, path)
		}
	}))
	go l.work()
	in := bufio.NewScanner(os.Stdin)
	in.Buffer(make([]byte, 65536), 8<<20)
	for in.Scan() {
		l.handle(in.Bytes())
	}
	l.mu.Lock()
	l.closing = true
	if l.active != nil {
		l.cancel()
	}
	l.save()
	l.mu.Unlock()
}

// Mounted exclusively on the loopback host. Only files supplied over the native pipe.
func withPlaylist(h http.Handler, key string) http.Handler {
	decoder := json.NewDecoder(os.Stdin)
	var paths []string
	if decoder.Decode(&paths) != nil || len(paths) > 1500 {
		os.Exit(1)
	}
	var roomFilesMu sync.RWMutex
	go func() { readRoomFiles(decoder, &paths, &roomFilesMu); os.Exit(0) }()
	return serveRoomFiles(h, key, &paths, &roomFilesMu)
}

func readRoomFiles(decoder *json.Decoder, paths *[]string, mu *sync.RWMutex) {
	for {
		var batch []string
		if decoder.Decode(&batch) != nil {
			return
		}
		if len(batch) != 1 {
			continue
		}
		p := batch[0]
		if !filepath.IsAbs(p) || !videoExt.MatchString(p) {
			continue
		}
		info, err := os.Lstat(p)
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		mu.Lock()
		found := false
		for _, old := range *paths {
			if old == p {
				found = true
				break
			}
		}
		if !found && len(*paths) < 1500 {
			*paths = append(*paths, p)
		}
		mu.Unlock()
	}
}

func serveRoomFiles(h http.Handler, key string, files *[]string, mu *sync.RWMutex) http.Handler {
	prefix := "/saved/" + key + "/"
	return http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if !strings.HasPrefix(q.URL.Path, prefix) {
			h.ServeHTTP(w, q)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		mu.RLock()
		paths := *files
		mu.RUnlock()
		name := strings.TrimPrefix(q.URL.Path, prefix)
		if name == "list" {
			var rows []map[string]any
			for n, p := range paths {
				z, e := os.Lstat(p)
				if e == nil && z.Mode().IsRegular() && videoExt.MatchString(p) {
					rows = append(rows, map[string]any{"name": filepath.Base(p), "size": z.Size(), "url": prefix + strconv.Itoa(n)})
				}
			}
			jsonOut(w, rows)
			return
		}
		n, e := strconv.Atoi(name)
		if e != nil || n < 0 || n >= len(paths) || !videoExt.MatchString(paths[n]) {
			fail(w, 404)
			return
		}
		if !audioRoute(w, q, paths[n]) {
			http.ServeFile(w, q, paths[n])
		}
	})
}
