package main

import (
	"context"
	"encoding/json"
	"net/http"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Match explicit episode numbers within one folder and season. Never guess
// across seasons, duplicate encodes, gaps, extras, or a different release.
var episodeName = regexp.MustCompile(`(?i)(?:^|[ ._\[(-])((?:s\d{1,3})?e|episode[ ._-]*|серия[ ._-]*|\d{1,3}x)([0-9]{1,4})(?:[^0-9]|$)`)
var plainEpisode = regexp.MustCompile(`^([0-9]{1,3})(?:[^0-9]|$)`)
var extraName = regexp.MustCompile(`(?i)(?:^|[ /\\._-])(sample|trailer|extra[s]?|bonus|трейлер|семпл|бонус)(?:[ /\\._-]|$)`)

func episodeID(f torFile) (string, int) {
	if f.ID <= 0 || f.Length <= 0 || !videoExt.MatchString(f.Path) || extraName.MatchString(f.Path) {
		return "", -1
	}
	name := strings.ToLower(filepath.Base(f.Path))
	dir := filepath.Dir(f.Path) + "/"
	if m := episodeName.FindStringSubmatch(name); m != nil {
		n, _ := strconv.Atoi(m[2])
		return dir + m[1], n
	}
	if m := plainEpisode.FindStringSubmatch(name); m != nil {
		n, _ := strconv.Atoi(m[1])
		return dir, n
	}
	return "", -1
}
func followingEpisode(file torFile, files []torFile) torFile {
	group, n := episodeID(file)
	var next torFile
	if n < 0 {
		return next
	}
	for _, candidate := range files {
		g, i := episodeID(candidate)
		if g == group && i == n+1 && candidate.ID != file.ID {
			if next.ID != 0 {
				return torFile{}
			}
			next = candidate
		}
	}
	return next
}
func (l *library) queueNext(m *MovieFile) bool {
	if !m.Smart || m.State != "ready" || m.Kind != "tv" || m.NextIndex <= 0 || m.NextIndex == m.Index || !magnetHash.MatchString(m.Hash) {
		return false
	}
	for _, f := range l.Items {
		if strings.EqualFold(f.Hash, m.Hash) && f.Index == m.NextIndex {
			return false
		}
	}
	next := m.Selection
	next.Index = m.NextIndex
	next.Label = m.NextLabel
	l.Items = append(l.Items, &MovieFile{ID: token()[:16], Selection: next, Dir: m.Dir, State: "queued"})
	return true
}

type segment struct {
	Start int    `json:"start"`
	End   int    `json:"end"`
	Kind  string `json:"kind"`
}

const frameSize = 12 * 8

func difference(a, b []byte) int {
	total := 0
	for i, v := range a {
		d := int(v) - int(b[i])
		if d < 0 {
			d = -d
		}
		total += d
	}
	return total / frameSize
}

// Compare 1 fps luminance samples at all possible integer start offsets.
// Static title cards and isolated fades do not qualify as an opening.
func matchingPart(a, b []byte, kind string) segment {
	na, nb := len(a)/frameSize, len(b)/frameSize
	best := segment{}
	for shift := 12 - na; shift <= nb-12; shift++ {
		run, changes, miss := 0, 0, 0
		for i := max(0, -shift); i < min(na, nb-shift); i++ {
			j := i + shift
			x, y := a[i*frameSize:(i+1)*frameSize], b[j*frameSize:(j+1)*frameSize]
			if difference(x, y) > 9 {
				if run >= 5 && miss == 0 {
					miss++
					run++
					continue
				}
				run, changes, miss = 0, 0, 0
				continue
			}
			if run > 0 && difference(x, a[(i-1)*frameSize:i*frameSize]) >= 4 {
				changes++
			}
			run++
			if run >= 12 && changes >= 5 && run > best.End-best.Start {
				if kind == "credits" && (na-i > 70 || nb-j > 70) {
					continue
				}
				best = segment{i - run + 1, i + 1, kind}
			}
		}
	}
	return best
}
func seconds(ctx context.Context, path string) int {
	data, err := mediaCommand(ctx, "ffprobe", append(codecArgs(path), "-show_entries", "format=duration", "-of", "csv=p=0"), 128)
	if err != nil {
		return 0
	}
	v, _ := strconv.ParseFloat(strings.TrimSpace(string(data)), 64)
	if !(v > 90 && v <= 86400) {
		return 0
	}
	return int(v)
}
func videoSamples(ctx context.Context, path string, start, length int) ([]byte, error) {
	args := append([]string{"-nostdin", "-threads", "2", "-ss", strconv.Itoa(start)}, codecArgs(path)...)
	args = append(args, "-map", "0:v:0", "-t", strconv.Itoa(length), "-an", "-sn", "-filter_threads", "1", "-vf", "fps=1,scale=12:8,format=gray", "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1")
	return mediaCommand(ctx, "ffmpeg", args, 1<<18)
}

var sampleSlot = make(chan struct{}, 1)

func (l *library) segmentRoute(w http.ResponseWriter, q *http.Request, id string) {
	w.Header().Set("Cache-Control", "no-store")
	l.mu.Lock()
	var a, b *MovieFile
	for _, m := range l.Items {
		if m.ID+filepath.Ext(m.Name) == id && m.Kind == "tv" && m.available() {
			a = m
			break
		}
	}
	if a != nil {
		for _, m := range l.Items {
			if m.ID == a.ID || m.Key != a.Key || m.Kind != "tv" || m.Hash != a.Hash || m.Index == a.Index || !m.available() {
				continue
			}
			b = m
			break
		}
	}
	if a == nil || b == nil {
		l.mu.Unlock()
		fail(w, 404)
		return
	}
	first, second, other := a.path(), b.path(), b.ID
	l.mu.Unlock()
	select {
	case sampleSlot <- struct{}{}:
		defer func() { <-sampleSlot }()
	default:
		fail(w, 503)
		return
	}
	ctx, cancel := context.WithTimeout(q.Context(), 55*time.Second)
	defer cancel()
	x, y := seconds(ctx, first), seconds(ctx, second)
	width := min(180, x/3, y/3)
	if width < 30 {
		fail(w, 422)
		return
	}
	parts := []segment{}
	for _, kind := range []string{"intro", "credits"} {
		left, right := 0, 0
		if kind == "credits" {
			left, right = x-width, y-width
		}
		aa, err := videoSamples(ctx, first, left, width)
		if err != nil {
			fail(w, 422)
			return
		}
		bb, err := videoSamples(ctx, second, right, width)
		if err != nil {
			fail(w, 422)
			return
		}
		match := matchingPart(aa, bb, kind)
		if match.End > 0 && match.End < width-1 {
			match.Start += left
			match.End += left
			parts = append(parts, match)
		} else if kind == "credits" && match.Start > 1 && match.End > 0 {
			match.Start += left
			match.End += left
			parts = append(parts, match)
		}
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"paired": other, "segments": parts})
}
