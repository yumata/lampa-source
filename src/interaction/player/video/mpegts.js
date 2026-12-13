import Platform from '../../../core/platform'
import Storage from '../../../core/storage/storage'
import Manifest from '../../../core/manifest'
import Utils from '../../../utils/utils'

/**
 * Воспроизведение «сырого» live MPEG-TS по HTTP (Astra/Cesbo, udpxy, .ts и т.п.)
 * через Media Source Extensions с помощью mpegts.js.
 *
 * Браузер не умеет играть MPEG-TS в <video> напрямую, поэтому поток перепаковывается в MSE.
 * Дополнительно модуль решает две проблемы эфирных потоков:
 *
 * 1. Чересстрочное H.264 с кодированием по полям (PAFF, 1080i): каждое поле приходит отдельным PES,
 *    mpegts.js отдаёт их декодеру как отдельные кадры, и Chrome падает с PIPELINE_ERROR_DECODE.
 *    FieldJoiner склеивает пару полей в один PES = один кадр.
 *
 * 2. Сервер отдаёт по одному соединению медленнее битрейта потока: соединение копит отставание,
 *    и Astra его рвёт. MultiSource при отставании открывает дополнительные соединения «внахлёст»
 *    и сшивает их по временным меткам PES, без дублей и разрывов.
 */

const PTS_WRAP = 8589934592
const PTS_HALF = PTS_WRAP / 2

let player   = null
let source   = null
let loading  = false
let lib_wait = []

function tsDiff(a, b){
    let x = (a - b) % PTS_WRAP

    if(x > PTS_HALF) x -= PTS_WRAP
    else if(x < -PTS_HALF) x += PTS_WRAP

    return x
}

function payloadOffset(p){
    let off = 4

    if(p[3] & 0x20) off += 1 + p[4]

    return off
}

function pesTimestamp(p){
    let s = p.subarray(payloadOffset(p))

    if(s.length < 14 || s[0] !== 0 || s[1] !== 0 || s[2] !== 1) return null

    let flags = s[7] >> 6

    if(!(flags & 2)) return null

    let o = flags === 3 && s.length >= 19 ? 14 : 9 // DTS, если есть, иначе PTS

    return ((s[o] >> 1) & 7) * 1073741824 + s[o + 1] * 4194304 + (s[o + 2] >> 1) * 32768 + s[o + 3] * 128 + (s[o + 4] >> 1)
}

/**
 * Разбор PAT/PMT. Возвращает {pmt, streams: {pid: stream_type}} — дополняет переданный объект.
 */
function parsePsi(p, pid, state){
    let pl = p.subarray(payloadOffset(p))

    pl = pl.subarray(1 + pl[0])

    let slen = ((pl[1] & 0x0f) << 8) | pl[2]

    if(pid === 0){
        for(let j = 8; j < 3 + slen - 4; j += 4){
            if(((pl[j] << 8) | pl[j + 1]) !== 0) state.pmt = ((pl[j + 2] & 0x1f) << 8) | pl[j + 3]
        }
    }
    else{
        let k = 12 + (((pl[10] & 0x0f) << 8) | pl[11])

        while(k < 3 + slen - 4){
            let type = pl[k]
            let ep   = ((pl[k + 1] & 0x1f) << 8) | pl[k + 2]
            let il   = ((pl[k + 3] & 0x0f) << 8) | pl[k + 4]

            state.streams[ep] = type

            if(type === 0x1b && state.video < 0) state.video = ep

            k += 5 + il
        }
    }
}

/**
 * Копия части типизированного массива (Uint8Array.prototype.slice нет в старых браузерах)
 */
function copyBytes(a, start, end){
    return new Uint8Array(a.subarray(start, end))
}

/**
 * Заполнение части массива (Uint8Array.prototype.fill нет в старых браузерах)
 */
function fillBytes(a, value, start, end){
    for(let i = start; i < end; i++) a[i] = value
}

/**
 * Есть ли потоковое чтение ответа через fetch (Chrome 52+, Safari 10.1+, Firefox 65+)
 */
function hasFetchStream(){
    return typeof window.fetch === 'function' &&
           typeof window.ReadableStream !== 'undefined' &&
           typeof window.Response !== 'undefined' &&
           'body' in window.Response.prototype
}

const TEXT_LIMIT  = 48 * 1024 * 1024 // XHR в текстовом режиме: столько байт держит одно соединение
const TEXT_ROTATE = 40 * 1024 * 1024 // а с этого момента уже открываем ему смену

/**
 * Потоковое чтение HTTP-ответа по кускам.
 *
 * Где есть fetch + ReadableStream — используем их. Иначе XMLHttpRequest, который есть везде, где есть MSE:
 * ответ читаем как текст с charset=x-user-defined (каждый символ = один байт) и забираем новую часть responseText.
 * Свои загрузчики mpegts.js тут не подходят: XHR у них только с Range и отдаёт данные лишь в конце ответа,
 * а у live-потока конца нет. Текст в XHR копится, поэтому соединение живёт до TEXT_LIMIT байт,
 *   заранее (на TEXT_ROTATE) просим открыть ему смену — MultiSource сошьёт их по временным меткам.
 *
 * @param {string} url
 * @param {{headers: function(string), data: function(Uint8Array), end: function, error: function(string), rotate: function}} h
 * @returns {{abort: function}}
 */
function openStream(url, h){
    let stopped = false
    let call    = (name, arg) => { if(!stopped && h[name]) h[name](arg) }

    if(hasFetchStream()){
        let ctrl   = typeof AbortController !== 'undefined' ? new AbortController() : null
        let reader = null

        fetch(url, {cache: 'no-store', signal: ctrl ? ctrl.signal : undefined}).then((res) => {
            if(stopped) return
            if(!res.ok || !res.body) return call('error', 'HTTP ' + res.status)

            call('headers', res.headers.get('content-type') || '')

            reader = res.body.getReader()

            let pump = () => {
                reader.read().then((r) => {
                    if(stopped) return
                    if(r.done) return call('end')

                    call('data', r.value)

                    pump()
                }, (e) => call('error', (e && e.message) || 'Read error'))
            }

            pump()
        })['catch']((e) => call('error', (e && e.message) || 'Network error'))

        return {
            abort: () => {
                stopped = true

                // cancel() возвращает promise, который после abort() отклоняется — гасим явно
                try{ if(reader) reader.cancel()['catch'](() => {}) } catch(e){}
                try{ if(ctrl) ctrl.abort() } catch(e){}
            }
        }
    }

    let xhr     = new XMLHttpRequest()
    let pos     = 0
    let rotated = false
    let poll    = null

    let finish = () => {
        clearInterval(poll)

        try{ xhr.abort() } catch(e){}
    }

    let readText = () => {
        let text

        try{ text = xhr.responseText } catch(e){ return }

        if(!text || text.length <= pos) return

        let n   = text.length - pos
        let out = new Uint8Array(n)

        for(let i = 0; i < n; i++) out[i] = text.charCodeAt(pos + i) & 0xff

        pos = text.length

        call('data', out)

        if(!rotated && pos >= TEXT_ROTATE){
            rotated = true

            call('rotate')
        }

        if(pos >= TEXT_LIMIT){
            stopped = true

            finish()

            if(h.end) h.end()
        }
    }

    xhr.open('GET', url, true)

    if(xhr.overrideMimeType) xhr.overrideMimeType('text/plain; charset=x-user-defined')

    xhr.onreadystatechange = () => {
        if(stopped) return

        if(xhr.readyState === 2){
            if(xhr.status < 200 || xhr.status >= 300){
                finish()

                return call('error', 'HTTP ' + xhr.status)
            }

            call('headers', xhr.getResponseHeader('Content-Type') || '')
        }
        else if(xhr.readyState === 3) readText()
        else if(xhr.readyState === 4){
            clearInterval(poll)

            if(xhr.status >= 200 && xhr.status < 300){
                readText()

                call('end')
            }
            else if(xhr.status) call('error', 'HTTP ' + xhr.status)
        }
    }

    xhr.onprogress = () => {
        if(!stopped) readText()
    }

    xhr.onerror = () => {
        clearInterval(poll)

        call('error', 'Network error')
    }

    // часть старых движков редко зовёт onprogress — дочитываем по таймеру
    poll = setInterval(() => { if(!stopped && xhr.readyState === 3) readText() }, 100)

    try{
        xhr.send()
    }
    catch(e){
        clearInterval(poll)

        setTimeout(() => call('error', e.message || 'Network error'), 0)
    }

    return {
        abort: () => {
            stopped = true

            finish()
        }
    }
}

/**
 * Склейка полей PAFF в один PES. На вход — TS-пакеты (Uint8Array по 188 байт), на выход — TS-пакеты.
 * До первого IDR-кадра видео отбрасывается, чтобы декодер не получил «половинки» кадров.
 */
function FieldJoiner(){
    let psi     = {pmt: -1, video: -1, streams: {}}
    let sps     = null
    let current = null
    let pending = null
    let started = false
    let out     = []

    function Bits(nal){
        let bytes = []
        let zeros = 0
        let n     = Math.min(nal.length, 256)
        let pos   = 0

        for(let i = 0; i < n; i++){
            let x = nal[i]

            if(zeros >= 2 && x === 3){ zeros = 0; continue }

            bytes.push(x)

            zeros = x === 0 ? zeros + 1 : 0
        }

        this.u = function(k){
            let v = 0

            for(let i = 0; i < k; i++){
                v = v * 2 + ((bytes[pos >> 3] >> (7 - (pos & 7))) & 1)
                pos++
            }

            return v
        }

        this.ue = function(){
            let lz = 0

            while(this.u(1) === 0 && lz < 32) lz++

            return (Math.pow(2, lz) - 1) + this.u(lz)
        }

        this.se = function(){
            let v = this.ue()

            return v & 1 ? (v + 1) / 2 : -v / 2
        }
    }

    function parseSps(nal){
        let r    = new Bits(nal.subarray(1))
        let prof = r.u(8)
        let sep  = 0

        r.u(16)
        r.ue()

        if([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].indexOf(prof) >= 0){
            let cf = r.ue()

            if(cf === 3) sep = r.u(1)

            r.ue()
            r.ue()
            r.u(1)

            if(r.u(1)){
                for(let i = 0; i < (cf !== 3 ? 8 : 12); i++){
                    if(r.u(1)){
                        let size = i < 6 ? 16 : 64, last = 8, next = 8

                        for(let j = 0; j < size; j++){
                            if(next !== 0) next = (last + r.se() + 256) % 256

                            last = next === 0 ? last : next
                        }
                    }
                }
            }
        }

        let l2  = r.ue() + 4
        let poc = r.ue()

        if(poc === 0) r.ue()
        else if(poc === 1){
            r.u(1)
            r.se()
            r.se()

            let c = r.ue()

            for(let k = 0; k < c; k++) r.se()
        }

        r.ue()
        r.u(1)
        r.ue()
        r.ue()

        sps = {l2, frame_mbs_only: r.u(1), sep}
    }

    function forEachNal(es, cb){
        let i = 0, n = es.length, start = -1

        while(i + 3 < n){
            if(es[i] === 0 && es[i + 1] === 0 && es[i + 2] === 1){
                if(start >= 0 && cb(es.subarray(start, i))) return

                i += 3
                start = i
            }
            else i++
        }

        if(start >= 0) cb(es.subarray(start))
    }

    function classify(pkts){
        let parts = [], total = 0

        for(let i = 0; i < pkts.length; i++){
            let p = pkts[i]
            let s = (p[3] & 0x10) ? p.subarray(payloadOffset(p)) : p.subarray(188)

            if(i === 0) s = s.subarray(9 + s[8])

            parts.push(s)
            total += s.length
        }

        let es = new Uint8Array(total), o = 0

        parts.forEach(s => { es.set(s, o); o += s.length })

        let info = null

        forEachNal(es, (nal) => {
            let type = nal[0] & 0x1f

            if(type === 7){
                try{ parseSps(nal) } catch(e){}
            }
            else if((type === 1 || type === 5) && sps){
                let r = new Bits(nal.subarray(1))

                r.ue()
                r.ue()
                r.ue()

                if(sps.sep) r.u(2)

                let frame_num = r.u(sps.l2), field = 0, bottom = 0

                if(!sps.frame_mbs_only){
                    field = r.u(1)

                    if(field) bottom = r.u(1)
                }

                info = {field, bottom, frame_num, idr: type === 5}

                return true
            }
        })

        return info
    }

    // первый TS-пакет второго поля: убираем PES-заголовок, снимаем PUSI, освободившееся место — в stuffing
    function stripPesHeader(p){
        let af_len = (p[3] & 0x20) ? p[4] : -1
        let off    = af_len >= 0 ? 5 + af_len : 4
        let pay    = p.subarray(off)
        let es     = pay.subarray(9 + pay[8])
        let q      = new Uint8Array(188)
        let nl     = 183 - es.length

        q[0] = 0x47
        q[1] = p[1] & ~0x40
        q[2] = p[2]
        q[3] = (p[3] & 0x0f) | 0x30
        q[4] = nl

        if(nl > 0){
            if(af_len > 0){
                q.set(p.subarray(5, 5 + af_len), 5)
                fillBytes(q, 0xff, 5 + af_len, 5 + nl)
            }
            else{
                q[5] = 0
                fillBytes(q, 0xff, 6, 5 + nl)
            }
        }

        q.set(es, 5 + nl)

        return q
    }

    function zeroPesLength(p){
        let off = payloadOffset(p)

        p[off + 4] = 0
        p[off + 5] = 0
    }

    function emitAll(pkts){
        for(let i = 0; i < pkts.length; i++) out.push(pkts[i])
    }

    function finishPes(pkts){
        let info = classify(pkts)

        if(!started){
            if(!info || !info.idr) return

            started = true
        }

        if(pending){
            if(info && info.field && info.frame_num === pending.frame_num && info.bottom !== pending.bottom){
                zeroPesLength(pending.pkts[0])

                emitAll(pending.pkts)

                out.push(stripPesHeader(pkts[0]))

                for(let i = 1; i < pkts.length; i++) out.push(pkts[i])

                pending = null

                return
            }

            emitAll(pending.pkts)

            pending = null
        }

        if(info && info.field) pending = {pkts, frame_num: info.frame_num, bottom: info.bottom}
        else emitAll(pkts)
    }

    function packet(p){
        let pid  = ((p[1] & 0x1f) << 8) | p[2]
        let pusi = p[1] & 0x40

        if(pid === psi.video){
            if(pusi){
                if(current) finishPes(current)

                current = [p]
            }
            else if(current) current.push(p)

            return
        }

        if(pusi && (pid === 0 || pid === psi.pmt)) parsePsi(p, pid, psi)

        out.push(p)
    }

    return {
        push: function(pkts){
            for(let i = 0; i < pkts.length; i++) packet(pkts[i])

            let result = out

            out = []

            return result
        }
    }
}

/**
 * Загрузка потока одним или несколькими соединениями со сшивкой по временным меткам PES.
 * Второе соединение открывается, только если текущее не успевает за эфиром.
 */
function MultiSource(url, callbacks){
    const STEP       = 4000 // не чаще одного нового соединения за STEP мс
    const MAX        = 4
    const LAG_RATIO  = 0.95 // соединение «не успевает», если эфир идёт быстрее, чем приходят данные
    const WARMUP     = 1500 // первые мс соединения не оцениваем
    const WINDOW     = 3000 // окно оценки скорости

    let conns     = []
    let active    = null
    let last      = {}
    let video_pid = -1
    let closed    = false
    let last_open = 0
    let fails     = 0
    let retry_timer

    function Conn(){
        let c = {
            rem: new Uint8Array(0),
            psi: {pmt: -1, video: -1, streams: {}},
            open: {},
            queue: [],
            first_v: null,
            last_v: null,
            first_at: 0,
            samples: [],
            got_data: false,
            stream: null,
            dead: false
        }

        c.feed = function(chunk){
            let buf = new Uint8Array(c.rem.length + chunk.length)

            buf.set(c.rem)
            buf.set(chunk, c.rem.length)

            let i = 0

            while(i + 188 <= buf.length){
                if(buf[i] !== 0x47){ i++; continue }

                c.packet(copyBytes(buf, i, i + 188))

                i += 188
            }

            c.rem = copyBytes(buf, i)
        }

        c.packet = function(p){
            let pid  = ((p[1] & 0x1f) << 8) | p[2]
            let pusi = p[1] & 0x40

            if(pid === 0 || pid === c.psi.pmt){
                if(pusi){
                    parsePsi(p, pid, c.psi)

                    if(video_pid < 0 && c.psi.video >= 0) video_pid = c.psi.video
                }

                if(c === active) callbacks.data([p], null) // PSI берём только из активного соединения

                return
            }

            if(!(pid in c.psi.streams)){
                if(c === active) callbacks.data([p], null)

                return
            }

            if(pusi){
                if(c.open[pid]) c.unit(c.open[pid])

                c.open[pid] = {pid, ts: pesTimestamp(p), pkts: [p]}
            }
            else if(c.open[pid]) c.open[pid].pkts.push(p)
        }

        c.unit = function(u){
            if(u.pid === video_pid && u.ts !== null){
                if(c.first_v === null){
                    c.first_v  = u.ts
                    c.first_at = Date.now()
                }

                c.last_v = u.ts

                let now = Date.now()

                // выборки начинаем после WARMUP: в первые секунды сервер отдаёт буфер быстрее эфира
                if(now - c.first_at >= WARMUP && (!c.samples.length || now - c.samples[c.samples.length - 1][0] >= 250)) c.samples.push([now, u.ts])

                if(c.samples.length > 40) c.samples.shift()
            }

            if(c === active){
                emit(u)
                checkSwitch()
            }
            else c.queue.push(u)
        }

        return c
    }

    function emit(u){
        if(u.ts === null) return callbacks.data(u.pkts, u)

        let l = last[u.pid]

        if(l === undefined || tsDiff(u.ts, l) > 0){
            last[u.pid] = u.ts

            callbacks.data(u.pkts, u)
        }
    }

    function nextOf(c){
        let i = conns.indexOf(c)

        return i >= 0 ? conns[i + 1] : null
    }

    function makeActive(c){
        active = c

        let q = c.queue

        c.queue = []

        q.forEach(emit)
    }

    function checkSwitch(){
        let n = nextOf(active)

        if(!n || n.first_v === null || last[video_pid] === undefined) return

        // активное соединение догнало начало следующего — переключаемся
        if(tsDiff(last[video_pid], n.first_v) >= 0){
            let old = active

            makeActive(n)
            drop(old)
        }
    }

    function drop(c){
        c.dead = true

        let i = conns.indexOf(c)

        if(i >= 0) conns.splice(i, 1)

        if(c.stream) c.stream.abort()
    }

    function open(){
        if(closed) return

        let c = Conn()

        conns.push(c)

        last_open = Date.now()

        if(!active) active = c

        c.stream = openStream(url, {
            data: (chunk) => {
                if(c.dead || closed) return

                if(!c.got_data){
                    c.got_data = true
                    fails = 0
                }

                c.feed(chunk)
            },
            // XHR скоро упрётся в лимит — заранее открываем смену, переключимся на неё без разрыва
            rotate: () => {
                if(!c.dead && !closed && conns[conns.length - 1] === c && conns.length < MAX) open()
            },
            end: () => ended(c),
            error: (msg) => ended(c, msg)
        })
    }

    function ended(c, msg){
        if(c.dead || closed) return

        let was_active = c === active
        let n          = nextOf(c)

        if(!c.got_data) fails++

        drop(c)

        if(fails > 5){
            closed = true

            callbacks.error(msg || 'Connection failed')

            return
        }

        if(was_active){
            if(n) makeActive(n)
            else{
                active = null

                retry_timer = setTimeout(open, fails ? 1000 : 0)
            }
        }
    }

    // скорость поступления эфира за последние WINDOW мс (стартовая «пачка» от сервера не искажает оценку)
    function lagging(c){
        if(!c || c.last_v === null || !c.samples.length) return false

        let now = Date.now()

        if(now - c.first_at < WARMUP) return false

        let from = null

        for(let i = c.samples.length - 1; i >= 0; i--){
            if(now - c.samples[i][0] >= WINDOW){ from = c.samples[i]; break }
        }

        if(!from) return false

        return tsDiff(c.last_v, from[1]) / 90 < (now - from[0]) * LAG_RATIO
    }

    let timer = setInterval(() => {
        if(closed || !active) return

        let newest = conns[conns.length - 1]

        if(conns.length < MAX && Date.now() - last_open >= STEP && lagging(newest)) open()
    }, 250)

    open()

    return {
        videoPid: () => video_pid,
        connections: () => conns.length,
        close: () => {
            closed = true

            clearInterval(timer)
            clearTimeout(retry_timer)

            conns.slice().forEach(drop)
        }
    }
}

/**
 * Загрузчик для mpegts.js (config.customLoader): MultiSource + FieldJoiner + стартовый буфер.
 * Наследуем mpegts.BaseLoader — статусы, колбэки и destroy берём из библиотеки.
 * Вызывать только после загрузки mpegts.js.
 */
function createLoaderClass(prebuffer){
    let Base   = mpegts.BaseLoader
    let Status = mpegts.LoaderStatus

    function TsLoader(){
        Base.call(this, 'lampa-ts-loader')

        this._needStash = true
        this._source    = null
        this._received  = 0
    }

    TsLoader.prototype = Object.create(Base.prototype)
    TsLoader.prototype.constructor = TsLoader

    TsLoader.prototype.open = function(data_source){
        let joiner   = FieldJoiner()
        let held     = []
        let released = prebuffer <= 0
        let t0       = null

        let deliver = (buf) => {
            this._status = Status.kBuffering

            let start = this._received

            this._received += buf.byteLength

            if(this.onDataArrival) this.onDataArrival(buf.buffer, start, this._received)
        }

        this._status = Status.kConnecting

        this._source = MultiSource(data_source.url, {
            data: (pkts, unit) => {
                pkts = joiner.push(pkts)

                if(pkts.length && this._status !== Status.kIdle){
                    let buf = new Uint8Array(pkts.length * 188)

                    for(let i = 0; i < pkts.length; i++) buf.set(pkts[i], i * 188)

                    if(released) deliver(buf)
                    else held.push(buf)
                }

                // копим первые секунды эфира, чтобы колебания скорости не вызывали остановок
                if(!released && unit && unit.ts !== null && unit.pid === this._source.videoPid()){
                    if(t0 === null) t0 = unit.ts
                    else if(tsDiff(unit.ts, t0) >= prebuffer * 90000){
                        released = true

                        held.forEach(deliver)

                        held = []
                    }
                }
            },
            error: (msg) => {
                this._status = Status.kError

                if(this.onError) this.onError(mpegts.LoaderErrors.EXCEPTION, {code: -1, msg})
            }
        })
    }

    TsLoader.prototype.abort = function(){
        if(this._source) this._source.close()

        this._source = null
        this._status = Status.kComplete
    }

    TsLoader.prototype.destroy = function(){
        this.abort()

        Base.prototype.destroy.call(this)
    }

    return TsLoader
}

function libPath(){
    let file = 'mpegts/mpegts.js'

    return window.location.protocol == 'file:' || window.location.href.indexOf('chrome-extension') > -1 ? Manifest.github_lampa + 'vender/' + file : './vender/' + file
}

/**
 * Загрузка mpegts.js. Без Promise: в старых движках его может не быть до загрузки библиотеки
 * (mpegts.js сам ставит полифил Promise и Object.assign)
 * @param {function(string?)} done - вызывается с текстом ошибки или без аргументов при успехе
 */
function loadLibrary(done){
    if(typeof mpegts !== 'undefined') return done()

    lib_wait.push(done)

    if(loading) return

    loading = true

    Utils.putScriptAsync([libPath()], () => {
        loading = false

        let waiters = lib_wait

        lib_wait = []

        waiters.forEach(w => typeof mpegts !== 'undefined' ? w() : w('mpegts.js not loaded'))
    }, false, false, false)
}

/**
 * Можно ли играть TS через MSE на этой платформе
 */
function supported(){
    if(Platform.is('tizen') && Storage.field('player') == 'tizen') return false
    if(Platform.is('orsay') && Storage.field('player') == 'orsay') return false

    let MS = window.MediaSource || window.WebKitMediaSource || window.ManagedMediaSource

    // сеть: fetch со стримом или XMLHttpRequest — второй есть всегда, поэтому достаточно MSE и типизированных массивов
    return !!(MS && MS.isTypeSupported && MS.isTypeSupported('video/mp4; codecs="avc1.640028,mp4a.40.2"') && typeof Uint8Array !== 'undefined' && typeof XMLHttpRequest !== 'undefined')
}

/**
 * Расширения, которые точно не сырой MPEG-TS (их играет браузер, hls.js или dash.js)
 */
const NOT_TS_EXT = /\.(m3u8?|mpd|mp4|m4v|m4s|mkv|webm|avi|mov|flv|wmv|mp3|aac|m4a|ogg|oga|ogv|opus|flac|wav|jpe?g|png|gif|webp|svg|html?|json|xml|txt|srt|vtt|ass)$/i

/**
 * Признаки сырого MPEG-TS в ссылке. Чем больше узнаём по ссылке, тем меньше лишних запросов,
 * но это только ускорение: всё, что сюда не попало, распознаётся по содержимому (sniff).
 */
const TS_URL_HINTS = [
    /\.(ts|mts|m2t|m2ts|trp|tp)$/i,                       // файл/поток .ts (Xtream Codes /live/u/p/1.ts и др.)
    /\/mpegts(\/|$)/i,                                     // Flussonic: /STREAM/mpegts, /streaming/mpegts/STREAM
    /\/(udp|rtp)\/@?[\d.]+:\d+/i,                          // udpxy, msd_lite: /udp/239.0.0.1:1234
    /\/play\/[\w\-]+\/?$/i,                                // Astra / Cesbo: /play/a023
    /\/stream\/(channel|channelid|channelnumber|channelname|service|mux)\//i, // TVHeadend
    /\/\d+:0:[\da-f]+:[\da-f]+:/i,                         // Enigma2: :8001/1:0:1:2EF4:441:1:C00000:0:0:0:
    /\/(auto|tuner\d+)\/v[\d.]+$/i,                        // HDHomeRun: :5004/auto/v5.1
    /\/live\/[^/]+\/[^/]+\/\d+\/?$/i                       // Xtream Codes без расширения: /live/USER/PASS/123
]

const TS_QUERY_HINT = /[?&](output|format|container|type|stream_type|ext)=(ts|mpegts|mpeg-?ts|m2ts)(&|$)/i

function splitUrl(src){
    let s = String(src || '').split('#')[0]
    let q = s.indexOf('?')

    return {path: q >= 0 ? s.slice(0, q) : s, query: q >= 0 ? s.slice(q) : ''}
}

/**
 * Ссылка явно похожа на сырой MPEG-TS поток — можно сразу запускать mpegts.js
 */
function match(src){
    if(!src || !/^https?:\/\//i.test(src)) return false

    let u = splitUrl(src)

    if(NOT_TS_EXT.test(u.path)) return false

    return TS_URL_HINTS.some(r => r.test(u.path)) || TS_QUERY_HINT.test(u.query) || /[?&]profile=pass(&|$)/i.test(u.query)
}

/**
 * Ссылка может оказаться MPEG-TS: http(s) и без расширения другого известного формата.
 * Такие ссылки проверяем по содержимому (sniff), прежде чем решать, кто их играет.
 */
function probable(src){
    if(!src || !/^https?:\/\//i.test(src)) return false

    return !NOT_TS_EXT.test(splitUrl(src).path)
}

/**
 * Content-Type ответа: true — MPEG-TS, false — точно другой формат, null — неизвестно, смотрим байты
 * (серверы часто отдают TS как application/octet-stream или вовсе без типа)
 */
function typeContent(ct){
    ct = String(ct || '').toLowerCase()

    if(/mp2t|mpegts|mpeg-ts|x-mpegts/.test(ct)) return true
    if(/mpegurl|dash\+xml|video\/(mp4|webm|x-matroska|quicktime|x-flv)|audio\/|text\/|json|image\//.test(ct)) return false

    return null
}

/**
 * В буфере есть 4 пакета TS подряд (0x47 каждые 188 байт) с любого смещения внутри первого пакета
 */
function hasSync(buf){
    for(let i = 0; i < 188 && i + 564 < buf.length; i++){
        if(buf[i] === 0x47 && buf[i + 188] === 0x47 && buf[i + 376] === 0x47 && buf[i + 564] === 0x47) return true
    }

    return false
}

/**
 * Определяем MPEG-TS по ответу сервера:
 * 1. Content-Type video/mp2t (и родственные) — сразу да; HLS/DASH/mp4/html — сразу нет.
 * 2. Иначе по байтам: пакеты TS по 188 байт начинаются с 0x47 — ищем 4 синхробайта подряд.
 */
function sniff(src, done){
    let finished = false
    let buf      = new Uint8Array(0)
    let stream   = null
    let timer    = setTimeout(() => finish(false), 8000)

    function finish(result){
        if(finished) return

        finished = true

        clearTimeout(timer)

        if(stream) stream.abort()

        done(result)
    }

    stream = openStream(src, {
        headers: (ct) => {
            let type = typeContent(ct)

            if(type !== null) finish(type)
        },
        data: (chunk) => {
            if(finished) return

            let nb = new Uint8Array(buf.length + chunk.length)

            nb.set(buf)
            nb.set(chunk, buf.length)

            buf = nb

            if(buf.length >= 188 * 5) finish(hasSync(buf))
        },
        end: () => finish(hasSync(buf)),
        error: () => finish(false)
    })

    // ответ мог прийти синхронно (ошибка send) — тогда stream ещё не был присвоен
    if(finished) stream.abort()
}

/**
 * Запуск
 * @param {string} src
 * @param {HTMLVideoElement} video
 * @param {{play: function, error: function}} callbacks
 */
function create(src, video, callbacks){
    destroy()

    let token = {}

    source = token

    loadLibrary((load_error) => {
        if(source !== token) return

        if(load_error){
            console.log('Player', 'mpegts.js load error:', load_error)

            return callbacks.error(load_error)
        }

        console.log('Player', 'mpegts.js start:', src)

        try{
            player = mpegts.createPlayer({
                type: 'mpegts',
                isLive: true,
                url: src
            }, {
                enableWorker: false, // свой загрузчик работает только в основном потоке
                enableStashBuffer: true,
                stashInitialSize: 512 * 1024,
                liveBufferLatencyChasing: false,
                lazyLoad: false,
                customLoader: createLoaderClass(3)
            })

            player.on(mpegts.Events.ERROR, (type, detail, info) => {
                console.log('Player', 'mpegts.js error:', type, detail, info && info.msg)

                if(type === mpegts.ErrorTypes.NETWORK_ERROR) callbacks.error('Network error: ' + ((info && info.msg) || detail))
            })

            player.attachMediaElement(video)
            player.load()
        }
        catch(e){
            console.log('Player', 'mpegts.js start error:', e.message)

            destroy()

            return callbacks.error(e.message)
        }

        callbacks.play()
    })
}

function isActive(){
    return !!source
}

function destroy(){
    let was = !!source

    source = null

    if(player){
        try{
            player.pause()
            player.unload()
            player.detachMediaElement()
            player.destroy()
        }
        catch(e){}

        player = null
    }

    return was
}

export default {
    supported,
    match,
    probable,
    sniff,
    openStream,
    typeContent,
    hasSync,
    create,
    isActive,
    destroy
}
