import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {listTorrents, supportsTorrents} from '../src/interaction/player/torrent_choices'

vi.mock('../src/core/storage/storage', () => {
    const values = name => settings[name]
    return {default: {field: values, get: values, value: values, cache: name => {
        cacheReads.push(name)
        return []
    }}}
})
vi.mock('../src/interaction/torserver', () => ({default: {url: () => configuredServer}}))
vi.mock('../src/utils/reguest', () => ({default: class {}}))
vi.mock('../src/core/api/api', () => ({default: {}}))
vi.mock('../src/core/lang', () => ({default: {translate: value => value}}))
vi.mock('../src/core/timer', () => ({default: {}}))
vi.mock('../src/core/manifest', () => ({default: {}}))
vi.mock('../src/core/platform', () => ({default: {}}))
vi.mock('../src/interaction/search/global', () => ({default: {}}))
vi.mock('../src/interaction/activity/activity', () => ({default: {}}))
vi.mock('../src/interaction/torrent', () => ({default: {}}))
vi.mock('../src/interaction/card_parser/card_parser', () => ({default: {}}))

const base = 'https://torrent.example.invalid/proxy/'
const hashA = 'a'.repeat(40)
const hashB = 'b'.repeat(40)
const hashC = 'c'.repeat(40)
const card = Object.freeze({id: 42, source: 'tmdb', name: 'Example', original_name: 'Example',
    title: 'Example', original_title: 'Example', number_of_seasons: 2, imdb_id: 'tt1234567', genres: []})
const current = Object.freeze({
    card, catalog: 'tmdb', mediaType: 'tv', mediaId: '42', season: 1, episode: 3,
    menu: 'quality', voice: 'LostFilm', quality: {mode: 'fixed', resolution: '1080p', range: 'SDR'},
    sourceKey: hashA, hash: hashA, fileId: 1, audio: 0,
    original: {url: 'https://other.example.invalid/secret', headers: {Authorization: 'private'}}
})

const saved = (hash, movie = card, title = 'Example.S01E03.720p.SDR.LostFilm') => ({
    hash, title, category: 'tv', data: JSON.stringify({lampa: true, movie})
})
const file = (id, path) => ({id, path, length: 2000})
const playable = [file(1, 'Example.S01E02.mp4'), file(4, 'Example.S01E03.mp4')]
const probe = (tracks = [{Type: 'audio', Index: 0, Title: 'LostFilm', Language: 'rus'}], video = {}) => ({
    DurationNS: 240000000000,
    Container: 'Quicktime',
    Tracks: [{Type: 'video', Width: 1280, Height: 720, Colorimetry: 'bt709', ...video}, ...tracks]
})
const response = (data, status = 200) => new Response(JSON.stringify(data), {status})

let settings, configuredServer, serverList, searchResults, resolutions, probes, requests, cacheReads, controller

beforeEach(() => {
    settings = {torrserver_tracktimecode: true, torrserver_savedb: false}
    configuredServer = base
    serverList = [saved(hashA), saved(hashB)]
    searchResults = []
    resolutions = {[hashB]: {...saved(hashB), file_stats: playable}}
    probes = {[hashB]: probe()}
    requests = []
    cacheReads = []
    controller = new AbortController()
    vi.stubGlobal('fetch', vi.fn(async (url, options) => {
        const parsed = new URL(url)
        const body = options.body && JSON.parse(options.body)
        requests.push({url: String(url), body, options})
        if(parsed.origin === 'https://index.example.invalid' &&
            ['/api/v2.0/indexers/all/results', '/api/v1/search'].includes(parsed.pathname)){
            return response(searchResults)
        }
        if(parsed.origin !== new URL(base).origin) return response({}, 404)
        if(parsed.pathname === '/proxy/torznab/search/') return response(searchResults)
        if(parsed.pathname === '/proxy/torrents'){
            if(body.action === 'list') return response(serverList)
            if(body.action === 'get') return response(resolutions[body.hash], resolutions[body.hash] ? 200 : 404)
            if(body.action === 'add'){
                const candidate = /btih:([a-f0-9]{40})/i.exec(body.link)?.[1]
                return response(resolutions[candidate], resolutions[candidate] ? 200 : 404)
            }
        }
        if(parsed.pathname === '/proxy/viewed' && body.action === 'set') return new Response(null,{status:200})
        const forProbe = /\/proxy\/gst\/([a-f0-9]{40})\/probe/.exec(parsed.pathname)
        if(forProbe && parsed.searchParams.get('index') === '4') return response(probes[forProbe[1]])
        return response({}, 404)
    }))
})

afterEach(() => {
    vi.unstubAllGlobals()
})

const browse = context => listTorrents(context || current, controller.signal)
const open = async context => (await browse(context))[0].resolve(controller.signal)

describe('torrent playback choices', () => {
    it('browsingIsReadOnly', async () => {
        serverList.push(saved(hashC, {...card, id: 44}), {hash: hashC, title: serverList[1].title})
        const rows = await browse()
        expect(rows.map(row => [row.hash, row.verified])).toEqual([[hashB, false]])
        const addRequests = requests.filter(request => request.body?.action === 'add')
        const viewedWrites = requests.filter(request => request.body?.action === 'set')
        expect(addRequests).toHaveLength(0)
        expect(viewedWrites).toHaveLength(0)
        expect(requests.map(request => request.body?.action)).toEqual(['list'])
    })

    it('selects the exact episode and binds history to the selected file, not the old playdata', async () => {
        const target = await open()
        expect(target.choice).toMatchObject({hash: hashB, fileId: 4, audio: 0, voice: 'LostFilm',
            verified: true, season: 1, episode: 3, quality: {
                mode: 'fixed', resolution: '720p', range: 'SDR'}})
        expect(target.duration).toBe(240)
        expect(target.playData.url).toBe(base + 'stream/Example.S01E03.mp4?link=' + hashB + '&index=4&play')
        expect(target.playData.headers).toBeUndefined()
        expect(target.playData.choiceSource).toMatchObject({hash: hashB, fileId: 4, audio: 0})
        expect(requests.map(request => request.body?.action)).toEqual(['list', 'get', undefined])
        await target.playData.viewed(123)
        expect(requests[3].body).toEqual({action: 'set', hash: hashB, file_index: 4, timecode: 123})
        settings.torrserver_tracktimecode = false
        await target.playData.viewed(456)
        expect(requests).toHaveLength(4)
    })

    it('ambiguousPack', async () => {
        resolutions[hashB].file_stats = [...playable, file(3, 'Example.1x03.other-cut.mp4')]
        await expect(open()).rejects.toThrow()
        expect(requests.map(request => request.body?.action)).toEqual(['list', 'get'])
    })

    it.each(['Example.S01E03-E04.mp4', 'Example.E03.mp4', 'Example.S01E03E04.mp4', 'Example.S01E03-S02E03.mp4',
        'Example.S01E03–04.mp4', 'Example.1x03x04.mp4'])(
        'rejects an unproven single-file episode (%s)', async path => {
            resolutions[hashB].file_stats = [file(4, path)]
            await expect(open()).rejects.toThrow()
        }
    )

    it('missingVoice', async () => {
        probes[hashB] = probe([{Type: 'audio', Index: 0, Title: 'Other Studio', Language: 'rus'}])
        const playedTargets = []
        await open().then(target => playedTargets.push(target.playData)).catch(() => {})
        expect(playedTargets).toEqual([])
        expect(requests.filter(request => request.body?.action === 'set')).toEqual([])
    })

    it('uses the verified GST track from the chosen file and keeps source keys free of URLs', async () => {
        settings.torrserver_gts = true
        probes[hashB] = probe([
            {Type: 'audio', Index: 0, Title: 'Original', Language: 'eng'},
            {Type: 'audio', Index: 1, Title: 'LostFilm', Language: 'rus'}
        ])
        const target = await open()
        expect(target.choice.audio).toBe(1)
        expect(target.choice.sourceKey).toBe(hashB)
        expect(target.playData.url).toBe(base + 'gst/' + hashB + '/master.m3u8?index=4&audio=1')
    })

    it('does not infer a translation from the language of the only track', async () => {
        serverList[1].title = 'Example.S01E03.720p.SDR'
        probes[hashB] = probe([{Type:'audio',Index:0,Language:'rus'}])
        const target = await open({...current,voice:''})
        expect(target.choice.voice).toBe('')
    })

    it('refuses to promise a selected track for a direct stream with multiple tracks', async () => {
        probes[hashB] = probe([
            {Type: 'audio', Index: 0, Title: 'Original', Language: 'eng'},
            {Type: 'audio', Index: 1, Title: 'LostFilm', Language: 'rus'}
        ])
        await expect(open()).rejects.toThrow()
    })

    it('does not launch a file after rejecting its advertised SDR range', async () => {
        probes[hashB] = probe(undefined, {VideoTransfer: 'pq'})
        await expect(open()).rejects.toThrow()
    })

    it('sharedTorrent', async () => {
        const rows = await browse()
        const hold = fetch.getMockImplementation()
        fetch.mockImplementation(async (url, options) => {
            const result = await hold(url, options)
            if(String(url).includes('/probe?')) controller.abort()
            return result
        })
        await expect(rows[0].resolve(controller.signal)).rejects.toMatchObject({name: 'AbortError'})
        expect(requests.map(request => request.body?.action)).toEqual(['list', 'get', undefined])
        controller = new AbortController()
        await expect(browse()).resolves.toHaveLength(1)
    })

    it('finds only Jackett results with a matching IMDb identity and adds only the selected torrent', async () => {
        const online = {...current, sourceKey: 'online-source', hash: undefined, fileId: undefined}
        settings = {...settings, parser_use: true, parser_torrent_type: 'jackett',
            jackett_url: 'https://index.example.invalid', jackett_url_two: '', jackett_key: 'parser-key',
            torrserver_url: base, torrserver_auth: true, torrserver_login: 'user', torrserver_password: 'example', torrserver_savedb: true}
        serverList = []
        const Title = 'Example.S01E03.720p.SDR.LostFilm'
        searchResults = {Results: [
            {Title, MagnetUri: 'magnet:?xt=urn:btih:' + hashA},
            {Title, Imdb: 'tt9876543', MagnetUri: 'magnet:?xt=urn:btih:' + hashC},
            {Title, Imdb: 'tt1234567', MagnetUri: 'magnet:?xt=urn:btih:' + hashB}
        ]}
        const rows = await browse(online)
        expect(rows.map(row => [row.hash,!!row.saved])).toEqual([[hashB,false]])
        expect(requests.flatMap(request => request.body ? [request.body.action] : [])).toEqual(['list'])
        const target = await rows[0].resolve(controller.signal)
        expect(target.playData.torrent_hash).toBe(hashB)
        const adds = requests.filter(request => request.body?.action === 'add')
        expect(adds.map(request => [request.body.link, request.body.save_to_db])).toEqual([
            ['magnet:?xt=urn:btih:' + hashB, true]
        ])
        expect(JSON.parse(adds[0].body.data).movie.imdb_id).toBe(card.imdb_id)
        const search = requests.find(request => request.url.startsWith(settings.jackett_url))
        expect(new URL(search.url).searchParams.get('Query')).toBe('Example S01')
        expect(search.options.headers?.Authorization).toBeUndefined()
        expect(search.options.credentials).toBe('omit')
        expect(cacheReads).toEqual([])
        expect(adds[0].options.headers.Authorization).toBe('Basic dXNlcjpleGFtcGxl')
        expect(adds[0].options.redirect).toBe('error')
    })

    it.each([
        ['prowlarr', {title: 'Example S01E03 720p SDR LostFilm', protocol: 'torrent', imdbId: 1234567,
            magnetUrl: 'magnet:?xt=urn:btih:' + hashB}],
        ['torrserver', {Title: 'Example S01E03 720p SDR LostFilm', IMDBID: 'tt1234567',
            Magnet: 'magnet:?xt=urn:btih:' + hashB}]
    ])('preserves verified identity through the %s parser', async (type, entry) => {
        settings = {...settings, parser_use: true, parser_torrent_type: type, torrserver_search_type: 'torznab',
            torrserver_url: base, prowlarr_url: 'https://index.example.invalid', prowlarr_url_two: ''}
        serverList = []
        searchResults = [entry]
        expect((await browse({...current, hash: undefined})).map(row => row.hash)).toEqual([hashB])
    })

    it('reuses a different file of the current saved pack for the next episode without searching', async () => {
        settings = {...settings, parser_use: true, parser_torrent_type: 'jackett',
            jackett_url: 'https://index.example.invalid', jackett_url_two: ''}
        serverList = [{...saved(hashB,card,'Example Season 1'),file_stats:playable}]
        const next = {...current, hash: hashB, fileId: 4, menu: 'next'}
        const rows = await browse(next)
        expect(rows.map(row => [row.hash,row.fileId,row.saved])).toEqual([[hashB,4,true]])
        const target = await rows[0].resolve(controller.signal)
        expect(target.playData.choiceSource.fileId).toBe(4)
        expect(requests.map(request => request.body?.action)).toEqual(['list','get',undefined])
        expect(await browse({...next, episode: 5})).toEqual([])
        expect(requests.map(request => request.body?.action)).toEqual(['list','get',undefined,'list'])
        settings.parser_use = false
        expect(await browse({...next, menu: 'quality'})).toEqual([])
    })

    it('rejects a file list that changed after browsing before sending probe', async () => {
        serverList[1].file_stats = playable
        const [row] = await browse()
        resolutions[hashB].file_stats = [file(4,'Replacement.S01E03.mp4')]
        await expect(row.resolve(controller.signal)).rejects.toThrow()
        expect(requests.map(request => request.body?.action)).toEqual(['list','get'])
    })

    it('uses original links for single-file movies with no inherited subtitles', async () => {
        const film = {id: 77, title: 'Example Movie', imdb_id: 'tt7654321'}
        const movie = {...current, card: film, mediaType: 'movie', mediaId: '77', season: 0, episode: 0,
            original: {subtitles: [{url: 'https://other.example.invalid/subtitle'}]}}
        serverList = [{...saved(hashB,film,'Example Movie 720p SDR LostFilm'),category:'movie'}]
        resolutions[hashB] = {...serverList[0], file_stats: [file(4,'Example Movie.mp4')]}
        const target = await open(movie)
        expect(target.playData.url).toContain('/stream/Example%20Movie.mp4?')
        expect(target.playData.subtitles).toBeUndefined()
    })

    it('skips a search result when two IDs disagree for the same work', async () => {
        settings = {...settings, parser_use: true, parser_torrent_type: 'prowlarr',
            prowlarr_url: 'https://index.example.invalid', prowlarr_url_two: ''}
        serverList = []
        searchResults = [{title:'Example S01E03 720p',protocol:'torrent',imdbId:1234567,tmdbId:44,
            categories:[{id:5000}], magnetUrl:'magnet:?xt=urn:btih:' + hashB}]
        expect(await browse({...current,hash:undefined})).toEqual([])
    })

    it('turns a base32 magnet into the exact server hash', async () => {
        settings = {...settings, parser_use: true, parser_torrent_type: 'prowlarr',
            prowlarr_url: 'https://index.example.invalid', prowlarr_url_two: ''}
        serverList = []
        searchResults = [{title:'Example S01E03 720p',protocol:'torrent',imdbId:1234567,
            magnetUrl:'magnet:?xt=urn:btih:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'}]
        expect((await browse({...current,hash:undefined})).map(row => row.hash)).toEqual(['0'.repeat(40)])
    })

    it('does not send Basic auth for an unconfigured fallback slot', async () => {
        settings = {...settings,torrserver_auth:true,torrserver_use_link:'two',torrserver_url:base,
            torrserver_url_two:'',torrserver_login:'user',torrserver_password:'other'}
        await browse()
        expect(requests[0].options.headers?.Authorization).toBeUndefined()
    })

    it('respects the known cut when reusing a saved source', async () => {
        serverList[1].title = 'Example.S01E03.Theatrical.720p'
        expect(await browse({...current,edition:'Director’s Cut'})).toEqual([])
    })

    it('works on clients without String.matchAll and reads underscored title hints', async () => {
        serverList[1].title = 'Example_S01E03_720p_SDR_LostFilm'
        const matchAll = vi.spyOn(String.prototype,'matchAll').mockImplementation(() => {
            throw new Error('String.matchAll is unavailable')
        })
        try{
            const rows = await browse()
            expect(rows.map(row => row.quality)).toEqual([{mode:'fixed',resolution:'720p',range:'SDR'}])
        }finally{
            matchAll.mockRestore()
        }
    })

    it('rejects userinfo in the server URL and binds requests to the configured base', async () => {
        configuredServer = 'https://user:secret@torrent.example.invalid/proxy/'
        expect(supportsTorrents(current)).toBe(false)
        expect(await browse()).toEqual([])
        expect(requests).toEqual([])
        configuredServer = base
        const [row] = await browse()
        configuredServer = 'https://unrelated.example.invalid/'
        await expect(row.resolve(controller.signal)).rejects.toThrow()
        expect(requests).toHaveLength(1)
    })
})

it('offers only the exact original series and season as an unverified manual option, validates the file on selection',async()=>{
    serverList=[]
    settings={...settings,parser_use:true,parser_torrent_type:'torrserver',torrserver_search_type:'torznab',torrserver_url:base,torrserver_savedb:true}
    const row=(title,id,imdb='')=>({Title:title,IMDBID:imdb,Magnet:'magnet:?xt=urn:btih:'+id})
    const label='Образец (1 сезон: 1-15 серии из 15) / Example / 2025 / 720p'
    searchResults=[row(label,hashB),row(label.replace('Example','Example Returns'),hashC),
      row(label.replace('1 сезон','2 сезон'),hashC),row(label,hashC,'tt555555'),
      row(label.replace('1-15','5-15'),hashC)]
    const result=await browse()
    expect(result.map(x=>[x.hash,x.unconfirmed])).toEqual([[hashB,true]])
    expect(requests.filter(x=>x.body?.action==='add')).toHaveLength(0)
    const target=await result[0].resolve(controller.signal)
    expect(target.choice.fileId).toBe(4)
    expect(target.choice.unconfirmed).toBe(true)
    expect(requests.find(x=>x.body?.action==='add').body.save_to_db).toBe(false)
    expect(await browse({...current,menu:'next'})).toEqual([])
})

it('keeps the configured /ts mount for catalog and search', async()=>{
    configuredServer=base+'ts'
    settings={...settings,parser_use:true,parser_torrent_type:'torrserver',torrserver_search_type:'torznab',torrserver_url:configuredServer}
    const paths=[]
    vi.stubGlobal('fetch',vi.fn(async url=>{
        paths.push(new URL(url).pathname)
        return response([])
    }))
    await browse()
    expect(paths).toEqual(['/proxy/ts/torrents','/proxy/ts/torznab/search/'])
})
