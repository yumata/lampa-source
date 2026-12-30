import {expect, test, vi, beforeEach, afterEach} from 'vitest'

// Результат каждого следующего ролика: ended или error
let results, launched, Preroll

vi.mock('../src/core/lang', ()=>({default: {translate: a=>a}}))
vi.mock('../src/core/vpn', ()=>({default: {code: ()=>'ru'}}))
vi.mock('../src/core/controller', ()=>({default: {enabled: ()=>({name: 'content'}), add: ()=>{}, toggle: ()=>{}, clear: ()=>{}}}))
vi.mock('../src/core/platform', ()=>({default: {get: ()=>'web', screen: ()=>true, is: ()=>false}}))
vi.mock('../src/core/timer', ()=>({default: {add: ()=>{}}}))
vi.mock('../src/core/manifest', ()=>({default: {cub_mirrors_allowed: ['cub.test'], github_lampa: ''}}))
vi.mock('../src/core/storage/storage', ()=>({default: {get: (n, d)=>d, set: ()=>{}}}))
vi.mock('../src/core/account/account', ()=>({default: {hasPremium: ()=>false}}))
vi.mock('../src/core/personal', ()=>({default: {confirm: ()=>false}}))
vi.mock('../src/services/metric', ()=>({default: {counter: ()=>{}}}))
vi.mock('../src/utils/utils', ()=>({default: {protocol: ()=>'https://', putScriptAsync: ()=>{}}}))
vi.mock('../src/utils/arrays', ()=>({default: {extend: ()=>{}}}))
vi.mock('../src/interaction/background', ()=>({default: {theme: ()=>{}}}))
vi.mock('../src/interaction/torserver', ()=>({default: {owns: url=>url.indexOf('torr') > -1}}))
vi.mock('../src/interaction/activity/activity', ()=>({default: {active: ()=>({component: 'full'})}}))
vi.mock('../src/utils/native_request', ()=>({default: {
    get: (url, wait, call)=>call(JSON.stringify({ad: ['a', 'b', 'c', 'd'].map(name=>({name, url: name, impressions: 1}))})),
    parse: JSON.parse,
    isArray: Array.isArray
}}))

let advert = ()=>({default: class{
    constructor(){
        let on = {}

        launched++

        this.listener = {follow: (name, call)=>on[name] = call}

        setTimeout(()=>on[results.shift() || 'ended'](), 1000)
    }
}})

vi.mock('../src/interaction/advert/preroll/v2', ()=>advert())
vi.mock('../src/interaction/advert/preroll/v3', ()=>advert())

beforeEach(async ()=>{
    vi.resetModules()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-30T12:00:00Z'))

    let elem = {find: ()=>elem, addClass: ()=>elem, append: ()=>elem, remove: ()=>elem}
    
    vi.stubGlobal('$', ()=>elem)
    vi.stubGlobal('window', {lampa_settings: {developer: {ads: true}}})

    results  = []
    launched = 0

    Preroll = (await import('../src/interaction/advert/preroll')).default

    Preroll.init()
})

afterEach(()=>{
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

// Запустить плеер и вернуть, сколько роликов было перед видео
function play(data = {}){
    let before = launched
    let called = 0

    Preroll.show(Object.assign({url: 'https://a.com/1.mp4'}, data), ()=>called++)

    vi.advanceTimersByTime(10000)

    expect(called).toBe(1)

    return launched - before
}

test('после показа перерыв 5 минут, затем реклама снова', ()=>{
    expect(play()).toBe(2)
    expect(play()).toBe(0)

    vi.advanceTimersByTime(1000 * 60 * 4)
    expect(play()).toBe(0)

    // Запуски без рекламы перерыв не продлевают
    vi.advanceTimersByTime(1000 * 60)
    expect(play()).toBe(2)
})

test('после одних ошибок перерыва нет', ()=>{
    results = ['error', 'error', 'error', 'error']

    expect(play()).toBe(4)
    expect(play()).toBe(2)
})

test('один показанный ролик и ошибка второго — перерыв есть', ()=>{
    results = ['ended', 'error', 'error', 'error']

    play()

    expect(play()).toBe(0)
})

test('повторный запуск во время рекламы не отменяет перерыв', ()=>{
    Preroll.show({url: 'https://a.com/1.mp4'}, ()=>{})

    // Второй ролик ещё идёт, первый уже показан
    vi.advanceTimersByTime(5500)
    expect(launched).toBe(2)

    Preroll.show({url: 'https://a.com/1.mp4'}, ()=>{})
    results = ['error', 'error', 'error']
    vi.advanceTimersByTime(10000)

    expect(play()).toBe(0)
})

test('continue_play не отключает рекламу', ()=>{
    let data = {url: 'https://a.com/1.mp4', continue_play: true}

    vi.stubGlobal('Lampa', {PlayerPlaylist: {get: ()=>[data]}})

    let called = 0

    Preroll.show(data, ()=>called++)
    vi.advanceTimersByTime(10000)

    expect(launched).toBe(2)
    expect(called).toBe(1)
})

test('торрент, YouTube и IPTV по-прежнему без рекламы', ()=>{
    expect(play({url: 'http://torr/1.mkv', torrent_hash: '1'})).toBe(0)
    expect(play({url: 'https://youtube.com/watch?v=1', youtube: true})).toBe(0)
    expect(play({iptv: true})).toBe(0)
})

test.each([
    'https://www.youtube.com/watch?v=1',
    'http://m.youtube.com/watch?v=1',
    '//youtube.com/embed/1',
    'HTTPS://YouTube.com'
])('трейлер без рекламы: %s', url=>{
    expect(play({url, youtube: true})).toBe(0)
})

test.each([
    'https://a.com/1.mp4?youtube.com',
    'https://a.com/1.mp4?u=https://www.youtube.com/watch',
    'https://a.com/1.mp4#//youtube.com/',
    'https://a.com/youtube.com/1.mp4',
    'https://youtube.com.a.com/1.mp4',
    'https://notyoutube.com/1.mp4',
    'https://youtube.com@a.com/1.mp4',
    'https://youtube.com:1@a.com/1.mp4'
])('youtube.com не в домене — реклама есть: %s', url=>{
    expect(play({url, youtube: true})).toBe(2)
})
