import {expect, test, vi, beforeEach, afterEach} from 'vitest'

let h = vi.hoisted(()=>({permit: {}, calls: [], reply: null}))

vi.mock('../src/core/account/permit', ()=>({default: h.permit}))
vi.mock('../src/core/manifest', ()=>({default: {cub_domain: 'cub'}}))
vi.mock('../src/utils/utils', ()=>({default: {protocol: ()=>'http://'}}))
vi.mock('../src/utils/reguest', ()=>({default: function(){
    this.silent = (url, success, error, post, params)=>{
        let call = {path: url.split('/api/storage/')[1], profile: params.headers.profile, json: post ? JSON.parse(post.json) : null}

        h.calls.push(call)

        setTimeout(()=>h.reply(call, success, error), 50)
    }
}}))

let Cloud, got, errors

let load = (name, profile = 1, urgent)=>Cloud.load({name, type: 'array_string', full: true, profile}, data=>{ got[name + profile] = data }, ()=>errors.push(name), urgent)
let mark = (value, profile = 1, remove)=>Cloud.save(profile, {id: null, name: 'v', value, remove, profile, saved: true})
let wait = (time)=>vi.advanceTimersByTime(time)

// новый сервер
let modern = (call, success)=>{
    let data = {}

    if(call.path == 'all') call.json.forEach(a=>{ data[a.name] = [a.name + call.profile] })

    success({secuses: true, data})
}

// сервер без storage/all и storage/batch
let old = (call, success, error)=>{
    if(call.path == 'all' || call.path == 'batch') error({status: 404})
    else success({secuses: true, data: ['old']})
}

beforeEach(async ()=>{
    vi.useFakeTimers()
    vi.resetModules()

    Object.assign(h.permit, {token: 't', account: {id: 7}})

    h.calls = []
    h.reply = modern
    got     = {}
    errors  = []

    Cloud = (await import('../src/core/storage/cloud')).default
})

afterEach(()=>{
    vi.useRealTimers()
})

test('списки, запрошенные почти одновременно, грузятся одним запросом', ()=>{
    load('a')
    wait(500)
    load('b')
    wait(600)

    expect(h.calls).toEqual([{path: 'all', profile: 1, json: [{name: 'a', type: 'array_string', full: true}, {name: 'b', type: 'array_string', full: true}]}])
    expect(got).toEqual({a1: ['a1'], b1: ['b1']})
})

test('срочный список не ждёт и забирает остальные с собой', ()=>{
    load('a')
    load('b', 1, true)
    wait(60)

    expect(h.calls.length).toBe(1)
    expect(Object.keys(got)).toEqual(['a1', 'b1'])
})

test('разные профили и больше 25 списков — разные запросы', ()=>{
    for(let i = 0; i < 30; i++) load('n' + i)

    load('n0', 2)
    wait(2000)

    expect(h.calls.map(a=>a.profile + ':' + a.json.length)).toEqual(['1:25', '1:5', '2:1'])
    expect(Object.keys(got).length).toBe(31)
})

test('старый сервер: списки загружаются по одному, пачкой больше не пробуем', ()=>{
    h.reply = old

    load('a')
    load('b')
    wait(2000)

    expect(got).toEqual({a1: ['old'], b1: ['old']})
    expect(h.calls.map(a=>a.path)).toEqual(['all', 'data/a/array_string?full=true', 'data/b/array_string?full=true'])

    load('c')
    wait(2000)

    expect(h.calls.length).toBe(4)
})

test('ошибка сети при загрузке сообщается каждому списку', ()=>{
    h.reply = (call, success, error)=>error({status: 0})

    load('a')
    load('b')
    wait(2000)

    expect(errors).toEqual(['a', 'b'])
})

test('изменения уходят пачкой до 50 и по порядку, служебные поля не отправляются', ()=>{
    for(let i = 0; i < 60; i++) mark('x' + i)

    wait(2000)

    expect(h.calls.map(a=>a.path + a.json.length)).toEqual(['batch50', 'batch10'])
    expect(h.calls[0].json[0]).toEqual({id: null, name: 'v', value: 'x0'})
    expect(h.calls[1].json[9].value).toBe('x59')
})

test('большие значения делятся, чтобы запрос не превысил предел сервера', ()=>{
    for(let i = 0; i < 6; i++) mark(i + 'я'.repeat(4000))

    wait(5000)

    expect(h.calls.length).toBe(2)
    h.calls.forEach(a=>expect(encodeURIComponent(JSON.stringify(a.json)).length).toBeLessThan(100000))
})

test('от значения остаётся последнее изменение, профили не смешиваются', ()=>{
    mark('a')
    mark('b', 2)
    mark('a', 1, true)
    wait(2000)

    expect(h.calls.map(a=>[a.profile, a.json])).toEqual([
        [2, [{id: null, name: 'v', value: 'b'}]],
        [1, [{id: null, name: 'v', value: 'a', remove: true}]]
    ])
})

test('без сети изменения ждут и уходят после подключения', ()=>{
    h.reply = (call, success, error)=>error({status: 0})

    mark('a')
    mark('b')
    wait(1000)

    h.reply = modern
    h.calls = []
    mark('a', 1, true)
    Cloud.flush()
    wait(1000)

    expect(h.calls.length).toBe(1)
    expect(h.calls[0].json.map(a=>a.value + (a.remove ? '-' : ''))).toEqual(['b', 'a-'])
})

test('старый сервер: изменения по одному, не чаще 120 в минуту, ничего не теряется', ()=>{
    h.reply = old

    for(let i = 0; i < 100; i++) mark('x' + i)

    wait(60000)
    expect(h.calls.length).toBeLessThan(120)

    wait(30000)
    expect(h.calls.filter(a=>a.path == 'update').map(a=>a.json.value)).toEqual(Array.from({length: 100}, (a, i)=>'x' + i))
})

test('после выхода или смены аккаунта чужое не отправляется', ()=>{
    mark('a')
    h.permit.account = {id: 8}
    wait(2000)

    expect(h.calls).toEqual([])
})

test('отказ сервера: повтора нет, вызвавший узнаёт', ()=>{
    let fail = vi.fn()

    h.reply = (call, success)=>success({error: true, code: 403})

    Cloud.save(1, {id: null, name: 'v', value: 'a'}, ()=>{}, fail)
    mark('b')
    wait(200000)

    expect(fail).toHaveBeenCalledTimes(1)
    expect(h.calls.length).toBe(1)
})
