import {expect, test, vi, beforeEach, afterEach} from 'vitest'

let h = vi.hoisted(()=>({store: {}, follow: {}, socket: {}, sent: [], answer: null, list: null, permit: {}, account: {}}))

vi.mock('../src/core/storage/storage', ()=>{
    let get = (name, empty)=>JSON.parse(h.store[name] || empty || '""')

    return {default: {
        listener: {follow: (name, fn)=>{ h.follow[name] = fn }},
        get,
        value: (name)=>h.store[name] || '',
        erase: (name)=>{ delete h.store[name] },
        cache: (name, max, empty)=>get(name, JSON.stringify(empty)),
        set: (name, value, nolisten)=>{
            h.store[name] = JSON.stringify(value)

            if(!nolisten && h.follow.change) h.follow.change({name, value})
        }
    }}
})
vi.mock('../src/core/socket', ()=>({default: {
    listener: {follow: (name, fn)=>{ h.socket[name] = fn }},
    send: (method, data)=>h.sent.push(data.params)
}}))
vi.mock('../src/core/account/account', ()=>({default: {
    hasPremium: ()=>10,
    Permit: h.permit
}}))
vi.mock('../src/core/account/listener', ()=>({default: {follow: (name, fn)=>{ h.account[name] = fn }}}))
vi.mock('../src/core/storage/cloud', ()=>({default: {
    load: (list, success)=>{ h.list = list; h.answer = success }
}}))

import Storage from '../src/core/storage/storage'
import Workers from '../src/core/storage/workers'

let worker

let start = (local, type = 'array_string')=>{
    if(local) h.store.view = JSON.stringify(local)

    worker = new Workers[type]('view')
    worker.init(type)
}

let login = (id, account = 7)=>{
    h.permit.access  = Boolean(id)
    h.permit.sync    = Boolean(id)
    h.permit.profile = id ? {id} : {}
    h.permit.account = id ? {id: account, token: 't', profile: {id}} : {}
}

let select = (id, account)=>{
    login(id, account)
    h.follow.change({name: 'account'})
}

let view = (empty = '[]')=>Storage.get('view', empty)

let mark = (value)=>Storage.set('view', Storage.get('view', '[]').concat(value))

let unmark = (value)=>{
    Storage.set('view', Storage.get('view', '[]').filter(a=>a !== value))

    worker.remove(value)
}

let added = ()=>h.sent.filter(a=>!a.remove).map(a=>a.value)

beforeEach(()=>{
    vi.useFakeTimers()

    global.Lampa = {Listener: {send: ()=>{}}}

    h.store  = {}
    h.sent   = []
    h.follow = {}
    h.answer = null

    login(1)
})

afterEach(()=>{
    vi.useRealTimers()
})

test('несколько отметок подряд отправляются все', ()=>{
    start([])
    h.answer([])

    ;['1', '2', '3'].forEach(mark)
    vi.advanceTimersByTime(3000)

    expect(added()).toEqual(['1', '2', '3'])
})

test('много отметок: уходят частями и не теряются', ()=>{
    start([])
    h.answer([])

    let list = Array.from({length: 150}, (a, i)=>i + '')

    list.forEach(mark)
    vi.advanceTimersByTime(2000)

    expect(h.sent.length).toBe(50)

    vi.advanceTimersByTime(10000)

    expect(added().sort()).toEqual(list.sort())
})

test('снятая до отправки отметка не возвращается', ()=>{
    start([])
    h.answer([])

    mark('1')
    unmark('1')
    vi.advanceTimersByTime(10000)

    expect(added()).toEqual([])
    expect(h.sent.filter(a=>a.remove).length).toBe(1)

    mark('1')
    vi.advanceTimersByTime(10000)

    expect(added()).toEqual(['1'])
})

test('отметка до загрузки списка отправляется, старые и полученные с сервера — нет', ()=>{
    start(['старая'])

    mark('новая')
    h.answer(['с сервера'])
    vi.advanceTimersByTime(10000)

    expect(added()).toEqual(['новая'])
    expect(Storage.get('view', '[]')).toEqual(['старая', 'новая', 'с сервера'])
})

test('объекты по id: уходит последнее значение каждого, до загрузки ничего', ()=>{
    start([], 'array_object_id')

    Storage.set('view', [{id: 1, a: 0}])
    vi.advanceTimersByTime(5000)
    expect(h.sent).toEqual([])

    h.answer([])

    Storage.set('view', [{id: 1, a: 1}, {id: 2, a: 1}])
    Storage.set('view', [{id: 1, a: 2}, {id: 2, a: 1}])
    vi.advanceTimersByTime(5000)

    expect(added()).toEqual([{id: 2, a: 1}, {id: 1, a: 2}])
})

test('у каждого профиля свой список под тем же именем', ()=>{
    start(['a'])
    h.answer([])

    select(2)
    expect(view()).toEqual([])

    mark('b')

    select(1)
    expect(view()).toEqual(['a'])

    select(2)
    expect(view()).toEqual(['b'])

    // подмена списка — не изменение, на сервер уходит только отметка
    vi.advanceTimersByTime(20000)
    expect(h.sent).toEqual([{id: null, name: 'view', value: 'b', profile: 2}])
})

test('после смены профиля сразу загружается весь его список', ()=>{
    start(['a'])
    h.answer([])
    vi.advanceTimersByTime(10000)

    select(2)
    vi.advanceTimersByTime(1000)

    expect(h.list).toEqual({name: 'view', type: 'array_string', full: true, profile: 2})

    h.answer(['с сервера'])
    expect(view()).toEqual(['с сервера'])

    select(1)
    expect(view()).toEqual(['a'])
})

test('ответ для прежнего профиля не попадает в новый', ()=>{
    start([])

    let late = h.answer

    select(2)
    late(['чужая'])

    expect(view()).toEqual([])
})

test('отметка перед сменой профиля уходит в свой профиль, а при смене аккаунта не уходит', ()=>{
    start([])
    h.answer([])

    mark('a')
    select(2)
    vi.advanceTimersByTime(5000)

    expect(h.sent).toEqual([{id: null, name: 'view', value: 'a', profile: 1}])

    mark('b')
    select(9, 8)
    vi.advanceTimersByTime(5000)

    expect(h.sent.length).toBe(1)
})

test('изменения с другого устройства принимаются только для своего профиля', ()=>{
    start([])
    h.answer([])

    h.socket.message({method: 'storage', data: {name: 'view', value: 'чужая', profile: 2}})
    h.socket.message({method: 'storage', data: {name: 'view', value: 'своя', profile: 1}})

    expect(view()).toEqual(['своя'])

    // старая версия без профиля: список загружается с сервера
    h.answer = null
    h.socket.message({method: 'storage', data: {name: 'view', value: 'неизвестно чья'}})
    vi.advanceTimersByTime(5000)

    expect(view()).toEqual(['своя'])
    expect(h.answer).not.toBe(null)
})

test('списки-объекты (как у плагинов) тоже делятся, удаление с другого устройства работает', ()=>{
    start({x: {a: 1}, y: {a: 1}}, 'object_object')
    h.answer({})

    h.socket.message({method: 'storage', data: {name: 'view', id: 'y', remove: true, profile: 1}})
    expect(view('{}')).toEqual({x: {a: 1}})

    select(2)
    expect(view('{}')).toEqual({})

    Storage.set('view', {z: {a: 2}})
    vi.advanceTimersByTime(5000)

    expect(h.sent).toEqual([{id: 'z', name: 'view', value: {a: 2}, profile: 2}])

    select(1)
    expect(view('{}')).toEqual({x: {a: 1}})
})

test('профиль сменили, пока список не был подключён', ()=>{
    start(['a'])
    select(2)
    mark('b')

    login(1)
    start()

    expect(view()).toEqual(['a'])
})

test('список без аккаунта достаётся первому профилю, после выхода не виден', ()=>{
    login(0)
    start(['a'])

    select(1)
    expect(view()).toEqual(['a'])

    select(0)
    expect(view()).toEqual([])

    select(1)
    expect(view()).toEqual(['a'])
})

test('пустое значение не роняет отправку и не уходит на сервер', ()=>{
    start(null, 'object_object')
    h.answer({})

    Storage.set('view', {a: undefined, b: {id: 1}})

    expect(()=>vi.advanceTimersByTime(2000)).not.toThrow()
    expect(h.sent.map(a=>a.id)).toEqual(['b'])
    expect(()=>worker.remove(undefined)).not.toThrow()
})
