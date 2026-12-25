import {expect, test, vi, beforeEach, afterEach} from 'vitest'

let h = vi.hoisted(()=>({
    manifest: {
        cub_mirrors: ['a.com', 'b.com', 'c.com'], cub_domain: 'a.com', cub_alive: 'https://a.com', cub_domain_prefer: '', fixed: false,
        get cub_mirrors_allowed(){ return this.fixed ? [this.cub_domain] : this.cub_mirrors }
    },
    cache: null
}))

vi.mock('../src/core/manifest', ()=>({default: h.manifest}))
vi.mock('../src/core/storage/storage', ()=>({default: {
    set: (name, value)=>{ h.manifest[name] = value },
    get: name=>h.manifest[name] || '',
    value: ()=>'',
    field: (name)=>name == 'request_caching'
}}))
vi.mock('../src/core/markers', ()=>({default: {normal: ()=>{}, error: ()=>{}}}))
vi.mock('../src/core/timer', ()=>({default: {add: ()=>{}}}))
vi.mock('../src/core/lang', ()=>({default: {translate: a=>a}}))
vi.mock('../src/core/platform', ()=>({default: {is: ()=>false}}))
vi.mock('../src/core/android', ()=>({default: {}}))
vi.mock('../src/interaction/noty', ()=>({default: {show: ()=>{}}}))
vi.mock('../src/utils/utils', ()=>({default: {}}))
vi.mock('../src/utils/cache', ()=>({default: {
    getData: ()=>Promise.resolve(h.cache),
    rewriteData: ()=>Promise.resolve()
}}))

let Hosts, Mirrors, Request, calls, server

// server(url, params) возвращает {ok} | {status, text, exception} | null (нет ответа до таймаута)
let ajax = (params)=>{
    calls.push(params.url)

    let reply = server(params.url, params)

    if(!reply) setTimeout(()=>params.error({status: 0}, 'timeout'), params.timeout)
    else if('ok' in reply) setTimeout(()=>params.success(reply.ok), 10)
    else setTimeout(()=>params.error({status: reply.status || 0, responseText: reply.text}, reply.exception || 'error'), 10)
}

let send = (url, post, params)=>{
    let result = {}

    new Request().silent(url, data=>{ result.data = data }, e=>{ result.error = e }, post, params)

    return result
}

let host = url=>url.split('/')[2]
let wait = async (time)=>{ await vi.advanceTimersByTimeAsync(time) }

beforeEach(async ()=>{
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T12:00:00Z'))
    vi.resetModules()

    h.manifest.cub_domain = 'a.com'
    h.manifest.cub_alive  = 'https://a.com'
    h.manifest.cub_domain_prefer = ''
    h.manifest.fixed = false
    h.cache = null
    calls   = []
    server  = ()=>({ok: {fine: true}})

    vi.stubGlobal('$', {ajax})
    vi.stubGlobal('window', {lampa_settings: {mirrors: true}, location: {protocol: 'http:'}, addEventListener: ()=>{}})
    vi.stubGlobal('Lampa', {Listener: {send: ()=>{}}})
    vi.stubGlobal('navigator', {onLine: true})
    vi.spyOn(console, 'log').mockImplementation(()=>{})

    Hosts   = (await import('../src/core/hosts')).default
    Mirrors = (await import('../src/core/mirrors')).default
    Request = (await import('../src/utils/reguest')).default
})

afterEach(()=>{
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

test('ссылка разбирается только по хосту', ()=>{
    expect(Hosts.parse('https://tmdb.a.com/x/12?b=1')).toMatchObject({mirror: 'a.com', sub: 'tmdb.', path: '/x/0'})
    expect(Hosts.parse('https://nota.com/x')).toBe(null)
    expect(Hosts.parse('http://proxy.net/https://a.com/x')).toBe(null)
    expect(Hosts.replace('https://tmdb.a.com/x?u=a.com', 'b.com')).toBe('https://tmdb.b.com/x?u=a.com')
})

test('после трёх сбоев хост на паузе, запросы сразу идут на другое зеркало, потом хост возвращается', async ()=>{
    server = url=>host(url) == 'a.com' ? {status: 0} : {ok: {fine: true}}

    for(let i of ['x', 'y', 'z']){
        let r = send('https://a.com/' + i)
        await wait(100)
        expect(r.data).toBeTruthy()
    }

    calls = []
    send('https://a.com/w')
    await wait(100)
    expect(calls).toEqual(['https://b.com/w'])

    // поддомен считается отдельно
    calls = []
    send('https://tmdb.a.com/')
    await wait(100)
    expect(host(calls[0])).toBe('tmdb.b.com')

    server = ()=>({ok: {fine: true}})
    await wait(60000)
    calls = []
    send('https://a.com/w')
    await wait(100)
    send('https://a.com/w')
    await wait(100)
    expect(calls.map(host)).toEqual(['a.com', 'a.com'])
})

test('не работает один адрес: на другое зеркало уходит только он', async ()=>{
    server = url=>url.indexOf('https://a.com/feed') == 0 ? null : {ok: {fine: true}}

    for(let i = 0; i < 2; i++){
        send('https://a.com/feed')
        await wait(31000)
        send('https://a.com/other')
        await wait(100)
    }

    calls = []
    send('https://a.com/feed')
    send('https://a.com/other')
    await wait(100)
    expect(calls).toEqual(['https://b.com/feed', 'https://a.com/other'])
})

test('после паузы идёт один пробный запрос, неудача удлиняет паузу', ()=>{
    for(let i = 0; i < 3; i++) Hosts.fail('https://a.com/' + 'xyz'[i])

    vi.advanceTimersByTime(60000)
    expect(Hosts.pick('https://a.com/n')).toBe('a.com')
    expect(Hosts.pick('https://a.com/n')).toBe('b.com')

    Hosts.fail('https://a.com/n')
    vi.advanceTimersByTime(61000)
    expect(Hosts.pick('https://a.com/m')).toBe('b.com')
    vi.advanceTimersByTime(240000)
    expect(Hosts.pick('https://a.com/m')).toBe('a.com')
})

test('запасным берётся проверенное зеркало; без сети сбои не считаются', ()=>{
    Hosts.checked('b.com', false)
    Hosts.checked('c.com', true)
    expect(Hosts.pick('https://a.com/x', ['a.com'])).toBe('c.com')
    expect(Hosts.pick('https://tmdb.a.com/x', ['a.com'])).toBe('c.com')

    navigator.onLine = false
    for(let i = 0; i < 9; i++) Hosts.fail('https://a.com/x')
    expect(Hosts.pick('https://a.com/x')).toBe('a.com')
})

test('все зеркала на паузе — запрос всё равно уходит', ()=>{
    h.manifest.cub_mirrors.forEach(m=>Hosts.checked(m, false))
    expect(Hosts.pick('https://a.com/x')).toBe('a.com')
    expect(Hosts.pick('https://a.com/x', [], true)).toBe('')
})

test('502 и заглушка уводят на другое зеркало, ответы сервера — нет', async ()=>{
    let cases = [
        [{status: 502, text: '<html>'}, 2],
        [{status: 403, text: '<html>'}, 2],
        [{status: 200, text: '<html>', exception: 'parsererror'}, 2],
        [{status: 500, text: '{"code":500}'}, 1],
        [{status: 403, text: '{"code":720}'}, 1],
        [{status: 401, text: ''}, 1],
        [{status: 404, text: '<html>'}, 1],
        [{ok: null}, 1]
    ]

    for(let [reply, count] of cases){
        Hosts.reset()
        calls  = []
        server = url=>host(url) == 'a.com' ? reply : {ok: {fine: true}}

        let r = send('https://a.com/x')
        await wait(100)
        expect(calls.length, JSON.stringify(reply)).toBe(count)
        expect(Boolean(r.data)).toBe(count == 2)
    }
})

test('POST после 5xx не повторяется, после обрыва повторяется', async ()=>{
    server = url=>host(url) == 'a.com' ? {status: 502, text: ''} : {ok: {fine: true}}
    let r = send('https://a.com/x', {a: 1})
    await wait(100)
    expect(calls.length).toBe(1)
    expect(r.error.status).toBe(502)

    calls  = []
    server = url=>host(url) == 'a.com' ? {status: 0} : {ok: {fine: true}}
    r = send('https://a.com/x', {a: 1})
    await wait(100)
    expect(r.data).toBeTruthy()
})

test('старый кеш отдаётся, только когда зеркала не ответили', async ()=>{
    h.cache = {time: 0, value: 'old'}
    server = url=>host(url) == 'b.com' ? {ok: 'new'} : {status: 0}
    let r = send('https://a.com/x', false, {cache: {life: 1}})
    await wait(100)
    expect(r.data).toBe('new')

    Hosts.reset()
    server = ()=>({status: 0})
    r = send('https://a.com/x', false, {cache: {life: 1}})
    await wait(100)
    expect(r.data).toBe('old')
})

test('ошибка отдаётся один раз, когда не ответил никто; чужие адреса не трогаем', async ()=>{
    server = ()=>({status: 0})
    let r = send('https://a.com/x')
    await wait(100)
    expect(calls.map(host)).toEqual(['a.com', 'b.com', 'c.com'])
    expect(r.error.status).toBe(0)

    calls = []
    send('https://other.net/x')
    await wait(100)
    expect(calls).toEqual(['https://other.net/x'])
})

// kinds: какие проверки проходит зеркало: m — короткая, b — длинная, t — каталог
let checker = kinds=>(url, params)=>{
    let name = host(url)
    let base = name.replace('tmdb.', '')
    let can  = kinds[url.split('://')[0] + ' ' + base] || kinds[base] || ''

    if(name != base) return can.indexOf('t') >= 0 ? {ok: {results: []}} : null

    return can.indexOf(params.data.data.length > 100 ? 'b' : 'm') >= 0 ? {ok: params.data.data} : null
}

test('зеркало зависает на длинных ответах — запуск не ждёт, зеркало меняется на исправное', async ()=>{
    let started = false

    server = checker({'a.com': 'm', 'c.com': 'mbt'})
    Mirrors.task(()=>{ started = true })
    await wait(20)
    expect(started).toBe(true)
    expect(h.manifest.cub_domain).toBe('a.com')

    await wait(30000)
    expect(h.manifest.cub_alive).toBe('https://c.com')
})

test('не меняем зеркало на такое же плохое и из-за одного каталога', async ()=>{
    server = checker({'a.com': 'm', 'b.com': 'm'})
    Mirrors.task()
    await wait(30000)
    expect(h.manifest.cub_domain).toBe('a.com')

    // первая проверка поставила каталоги всех зеркал на паузу
    Hosts.reset()

    server = checker({'a.com': 'mb', 'b.com': 'mbt'})
    Mirrors.task()
    await wait(30000)
    expect(h.manifest.cub_domain).toBe('a.com')
    expect(Hosts.pick('https://tmdb.a.com/')).toBe('b.com')
})

test('HTTP берём только без HTTPS, поддомены идут по нему же', async ()=>{
    server = checker({'http b.com': 'mbt'})
    Mirrors.task()
    await wait(60000)
    expect(h.manifest.cub_alive).toBe('http://b.com')

    calls = []
    send('https://tmdb.b.com/')
    await wait(20)
    expect(calls[0]).toBe('http://tmdb.b.com/')

    // HTTPS снова работает — возвращаемся
    server = checker({'a.com': 'mbt', 'http b.com': 'mbt'})
    Mirrors.task()
    await wait(60000)
    expect(h.manifest.cub_alive).toBe('https://a.com')
})

test('не ответил никто: зеркало прежнее, через минуту проверяем снова', async ()=>{
    let started = false

    server = ()=>null
    Mirrors.task(()=>{ started = true })
    await wait(30000)
    expect(started).toBe(true)
    expect(Mirrors.connected()).toBe(false)
    expect(h.manifest.cub_domain).toBe('a.com')

    server = checker({'a.com': 'mbt'})
    await wait(61000)
    expect(Mirrors.connected()).toBe(true)
})

test('сбой сразу после проверки: следующая проверка откладывается, а не пропускается', async ()=>{
    Mirrors.init()
    server = checker({'a.com': 'mbt'})
    Mirrors.task()
    await wait(5000)

    server = checker({'b.com': 'mbt'})
    for(let i of ['x', 'y', 'z']) Hosts.fail('https://a.com/' + i)

    await wait(10000)
    expect(h.manifest.cub_domain).toBe('a.com')
    await wait(80000)
    expect(h.manifest.cub_domain).toBe('b.com')
})

test('серия сбоев запускает внеочередную проверку', async ()=>{
    Mirrors.init()

    server = (url, params)=>params.type == 'POST' ? checker({'b.com': 'mbt'})(url, params) : url.indexOf('tmdb.b') > 0 ? {ok: {results: []}} : {status: 0}

    for(let i of ['x', 'y', 'z']) Hosts.fail('https://a.com/' + i)

    await wait(30000)
    expect(h.manifest.cub_domain).toBe('b.com')
})

test('выбранное вручную зеркало восстановилось — возвращаемся на него', async ()=>{
    server = checker({'b.com': 'mbt'})
    Mirrors.choose()
    await wait(30000)
    expect(h.manifest.cub_domain).toBe('b.com')

    // отвечает, но не полностью — рано
    server = checker({'a.com': 'm', 'b.com': 'mbt'})
    Mirrors.task()
    await wait(30000)
    expect(h.manifest.cub_domain).toBe('b.com')

    server = checker({'a.com': 'mbt', 'b.com': 'mbt'})
    Mirrors.task()
    await wait(30000)
    expect(h.manifest.cub_alive).toBe('https://a.com')
    expect(Hosts.pick('https://a.com/x')).toBe('a.com')
})

test('зеркало сменилось само, вручную не выбирали — остаёмся на новом', async ()=>{
    server = checker({'b.com': 'mbt'})
    Mirrors.task()
    await wait(30000)
    server = checker({'a.com': 'mbt', 'b.com': 'mbt'})
    Mirrors.task()
    await wait(30000)
    expect(h.manifest.cub_domain).toBe('b.com')
})

test('только выбранное: другие домены не используются ни в проверке, ни в запросах', async ()=>{
    h.manifest.fixed = true
    server = url=>host(url).indexOf('a.com') >= 0 ? null : {ok: {fine: true}}
    Mirrors.choose()
    for(let i = 0; i < 4; i++) send('https://a.com/' + 'xyzw'[i])
    let r = send('https://b.com/x')
    await wait(200000)
    expect(r.error).toBeTruthy()
    expect(calls.filter(url=>!/^https?:\/\/(tmdb\.)?a\.com\//.test(url))).toEqual([])
    expect(h.manifest.cub_domain).toBe('a.com')
})

test('только выбранное: домен отвечает лишь по HTTP — меняется только протокол', async ()=>{
    h.manifest.fixed = true
    server = checker({'http a.com': 'mbt', 'b.com': 'mbt'})
    Mirrors.choose()
    await wait(30000)
    expect(h.manifest.cub_alive).toBe('http://a.com')

    calls = []
    send('https://tmdb.b.com/')
    await wait(20)
    expect(calls).toEqual(['http://tmdb.a.com/'])
})

test('выбор во время проверки не теряется', async ()=>{
    server = checker({'a.com': 'mbt', 'c.com': 'mbt'})
    Mirrors.choose()
    h.manifest.cub_domain = 'c.com'
    Mirrors.choose()
    await wait(30000)
    expect(h.manifest.cub_alive).toBe('https://c.com')
    expect(calls.some(url=>host(url) == 'c.com')).toBe(true)
})
