import {describe, expect, test, vi} from 'vitest'

vi.mock('../src/core/platform', () => ({default: {is: () => false}}))
vi.mock('../src/core/storage/storage', () => ({default: {field: () => ''}}))
vi.mock('../src/core/manifest', () => ({default: {}}))
vi.mock('../src/utils/utils', () => ({default: {}}))

import TsStream from '../src/interaction/player/video/mpegts'

describe('MPEG-TS: распознавание по ссылке', () => {
    test.each([
        ['http://host:8000/play/a023', 'Astra / Cesbo'],
        ['https://tv.example.com/play/a023/', 'Astra за прокси без порта'],
        ['http://host:4022/udp/239.0.0.1:1234', 'udpxy'],
        ['http://host:4022/rtp/239.0.0.1:1234', 'udpxy rtp'],
        ['http://host:7088/udp/@239.1.1.1:5000', 'msd_lite с @'],
        ['http://host/channel_01/mpegts', 'Flussonic'],
        ['http://host/streaming/mpegts/channel_01', 'Flussonic Sapsan'],
        ['http://host:8080/live/user/pass/101.ts', 'Xtream Codes .ts'],
        ['http://host:8080/live/user/pass/101', 'Xtream Codes без расширения'],
        ['http://host:8080/user/pass/101.ts', 'Xtream Codes без /live/'],
        ['http://host:9981/stream/channelid/12345?profile=pass', 'TVHeadend'],
        ['http://host:9981/stream/channel/8d3e1a7b2f?ticket=abc', 'TVHeadend по UUID'],
        ['http://192.168.1.10:8001/1:0:1:2EF4:441:1:C00000:0:0:0:', 'Enigma2'],
        ['http://192.168.1.20:5004/auto/v5.1', 'HDHomeRun'],
        ['http://host/stream?id=5&output=ts', 'output=ts'],
        ['http://host/stream?id=5&format=mpegts', 'format=mpegts'],
        ['http://host/video/file.m2ts', '.m2ts'],
        ['http://host/live/ch1.ts#t=0', '.ts с якорем']
    ])('%s (%s)', (src) => {
        expect(TsStream.match(src)).toBe(true)
    })

    test.each([
        'http://host/live/ch1/index.m3u8',
        'http://host:8080/live/user/pass/101.m3u8',
        'http://host/manifest.mpd',
        'http://host/movie.mp4',
        'http://host/movie.mkv?play=1',
        'http://host:8090/stream/movie.mkv?link=abc&index=1&play',
        'http://host/channel/123',
        'http://host/play.php?id=5',
        'rtmp://host/live/stream',
        'udp://@239.0.0.1:1234',
        '',
        null
    ])('не трогаем: %s', (src) => {
        expect(TsStream.match(src)).toBe(false)
    })
})

describe('MPEG-TS: стоит ли проверять содержимое', () => {
    test('ссылка без расширения — проверяем', () => {
        expect(TsStream.probable('http://host/channel/123')).toBe(true)
        expect(TsStream.probable('http://host/stream.php?ch=5')).toBe(true) // php часто отдаёт поток
        expect(TsStream.probable('http://host/ch/5?token=x.m3u8')).toBe(true) // расширение в query не считается
    })

    test('известные форматы и не-http — не проверяем', () => {
        expect(TsStream.probable('http://host/index.m3u8')).toBe(false)
        expect(TsStream.probable('http://host/movie.mp4?x=1')).toBe(false)
        expect(TsStream.probable('rtsp://host/stream')).toBe(false)
    })
})

describe('MPEG-TS: распознавание по ответу сервера', () => {
    test('Content-Type', () => {
        expect(TsStream.typeContent('video/mp2t')).toBe(true)
        expect(TsStream.typeContent('video/MP2T; charset=binary')).toBe(true)
        expect(TsStream.typeContent('video/x-mpegts')).toBe(true)
        expect(TsStream.typeContent('application/vnd.apple.mpegurl')).toBe(false)
        expect(TsStream.typeContent('application/x-mpegURL')).toBe(false)
        expect(TsStream.typeContent('video/mp4')).toBe(false)
        expect(TsStream.typeContent('text/html')).toBe(false)
        expect(TsStream.typeContent('application/octet-stream')).toBe(null)
        expect(TsStream.typeContent('')).toBe(null)
    })

    function packets(offset, count){
        let buf = new Uint8Array(offset + count * 188)

        for(let i = 0; i < count; i++) buf[offset + i * 188] = 0x47

        return buf
    }

    test('синхробайты 0x47 каждые 188 байт', () => {
        expect(TsStream.hasSync(packets(0, 5))).toBe(true)
        expect(TsStream.hasSync(packets(57, 5))).toBe(true) // поток начался с середины пакета
        expect(TsStream.hasSync(packets(0, 3))).toBe(false)
        expect(TsStream.hasSync(new TextEncoder().encode('#EXTM3U\n#EXT-X-VERSION:3\n'.repeat(60)))).toBe(false)
        expect(TsStream.hasSync(new Uint8Array(1000))).toBe(false)
    })
})

describe('MPEG-TS: старые браузеры без fetch (XMLHttpRequest)', () => {
    // Имитация XHR старого движка: ответ растёт в responseText, байты — символы x-user-defined
    function installXhr(chunks, contentType){
        let instances = []

        function FakeXHR(){
            this.readyState = 0
            this.status = 0
            this.responseText = ''
            this.aborted = false
            instances.push(this)
        }

        // как в настоящих браузерах: неизвестный responseType (moz-chunked-arraybuffer) не принимается
        Object.defineProperty(FakeXHR.prototype, 'responseType', {
            get: function(){ return this._rt || '' },
            set: function(v){ if(['', 'text', 'arraybuffer', 'blob', 'json', 'document'].indexOf(v) >= 0) this._rt = v }
        })

        FakeXHR.prototype.open = function(){ this.readyState = 1 }
        FakeXHR.prototype.overrideMimeType = function(m){ this.mime = m }
        FakeXHR.prototype.getResponseHeader = function(){ return contentType }
        FakeXHR.prototype.abort = function(){ this.aborted = true }
        FakeXHR.prototype.send = function(){
            let x = this

            setTimeout(() => {
                x.status = 200
                x.readyState = 2
                x.onreadystatechange()

                chunks.forEach((c) => {
                    if(x.aborted) return

                    // старший байт как у x-user-defined (0xF7xx) — проверяем, что берём & 0xff
                    x.responseText += Array.prototype.map.call(c, b => String.fromCharCode(b >= 0x80 ? 0xF700 + b : b)).join('')
                    x.readyState = 3
                    x.onprogress()
                })

                if(x.aborted) return

                x.readyState = 4
                x.onreadystatechange()
            }, 0)
        }

        globalThis.window = {}
        globalThis.XMLHttpRequest = FakeXHR

        return instances
    }

    test('читает ответ кусками и отдаёт байты', async () => {
        let a = new Uint8Array([0x47, 0x01, 0xff, 0x80])
        let b = new Uint8Array([0x10, 0x47])
        let xhrs = installXhr([a, b], 'application/octet-stream')
        let got = [], type = null

        await new Promise((resolve) => {
            TsStream.openStream('http://host/ch', {
                headers: (ct) => { type = ct },
                data: (d) => got.push(Array.from(d)),
                end: resolve,
                error: resolve
            })
        })

        expect(xhrs[0].mime).toBe('text/plain; charset=x-user-defined')
        expect(type).toBe('application/octet-stream')
        expect(got.flat()).toEqual([0x47, 0x01, 0xff, 0x80, 0x10, 0x47])
        expect(got.length).toBe(2) // без повторов уже прочитанного
    })

    test('sniff распознаёт TS по байтам через XHR', async () => {
        let ts = new Uint8Array(188 * 6)

        for(let i = 0; i < 6; i++) ts[i * 188] = 0x47

        installXhr([ts.subarray(0, 300), ts.subarray(300)], 'application/octet-stream')

        expect(await new Promise(r => TsStream.sniff('http://host/ch', r))).toBe(true)
    })

    test('sniff: HLS-плейлист по Content-Type — не TS', async () => {
        let xhrs = installXhr([new Uint8Array(10)], 'application/vnd.apple.mpegurl')

        expect(await new Promise(r => TsStream.sniff('http://host/ch', r))).toBe(false)
        expect(xhrs[0].aborted).toBe(true) // соединение закрыто сразу
    })
})
