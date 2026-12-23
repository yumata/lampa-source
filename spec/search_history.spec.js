import {expect, test, vi, beforeEach, afterEach} from 'vitest'

// CUB: у каждого профиля свои строки, выдача — новые первыми, 50 штук
let rows, clock, offline, devices, calls

function save(profile, params){
    rows = rows.filter(r=>!(r.profile == profile && r.value.toLowerCase() == params.value.toLowerCase()))

    if(!params.remove) rows.push({profile, value: params.value, time: ++clock})
}

function server(profile){
    return rows.filter(r=>r.profile == profile).sort((a, b)=>b.time - a.time).map(r=>r.value).slice(0, 50)
}

async function device(profile, store = {}, premium = 10){
    let self = {profile: {id: profile}, store, socket: {}, storage: {}, sent: [], premium}

    vi.resetModules()

    vi.doMock('../src/core/account/account', ()=>({default: {hasPremium: ()=>self.premium}}))
    vi.doMock('../src/core/account/permit', ()=>({default: {
        token: 't',
        get access(){ return Boolean(self.profile.id) },
        get sync(){ return Boolean(self.profile.id) },
        get profile(){ return self.profile },
        account: {id: 7}
    }}))
    vi.doMock('../src/core/account/listener', ()=>({default: {follow: ()=>{}}}))
    vi.doMock('../src/core/manifest', ()=>({default: {cub_domain: 'cub'}}))
    vi.doMock('../src/utils/utils', ()=>({default: {protocol: ()=>'http://'}}))
    vi.doMock('../src/core/storage/storage', ()=>({default: {
        listener: {follow: (name, fn)=>{ self.storage[name] = fn }},
        get: (name, empty)=>JSON.parse(store[name] || empty),
        value: (name)=>store[name] || '',
        set: (name, value)=>{ store[name] = JSON.stringify(value) }
    }}))
    vi.doMock('../src/core/socket', ()=>({default: {
        listener: {follow: (name, fn)=>{ self.socket[name] = fn }},
        send: (method, data)=>{
            self.sent.push(data.params)

            devices.forEach(d=>{ if(d !== self) d.socket.message({method, data: JSON.parse(JSON.stringify(data.params))}) })
        }
    }}))
    vi.doMock('../src/utils/reguest', ()=>({default: function(){
        this.silent = (url, success, error, post, params)=>{
            let id = params.headers.profile

            setTimeout(()=>{
                if(offline) return error({})

                calls.push(url)

                let json = JSON.parse(post.json)

                if(url.indexOf('/batch') > 0) json.forEach(a=>save(id, a))

                success({secuses: true, data: {search_history: server(id)}})
            }, 50)
        }
    }}))

    self.history = (await import('../src/core/account/search_history')).default
    self.history.init()

    self.select = (id)=>{
        self.profile = {id}
        self.storage.change({name: 'account'})
    }

    devices.push(self)

    return self
}

let wait = (time = 20000)=>vi.advanceTimersByTime(time)

beforeEach(()=>{
    vi.useFakeTimers()

    rows    = []
    clock   = 0
    offline = false
    devices = []
    calls   = []
})

afterEach(()=>{
    vi.useRealTimers()
})

test('порядок на новом устройстве такой же, как в CUB', async ()=>{
    ;['a', 'b', 'c'].forEach(value=>save(1, {value}))

    let tv = await device(1)

    wait()

    expect(tv.history.get()).toEqual(['a', 'b', 'c'])
})

test('список CUB заменяет перепутанный на устройстве', async ()=>{
    ;['a', 'b', 'c'].forEach(value=>save(1, {value}))

    let tv = await device(1, {search_history_1: '["c","b","удалён раньше","a"]'})

    wait()

    expect(tv.history.get()).toEqual(['a', 'b', 'c'])
})

test('быстрые запросы, повтор и удаление доходят до второго устройства', async ()=>{
    let tv = await device(1), phone = await device(1)

    wait()

    ;['a', 'b', 'c', 'A'].forEach(tv.history.add)

    wait()

    expect(tv.history.get()).toEqual(['b', 'c', 'A'])
    expect(phone.history.get()).toEqual(['b', 'c', 'A'])
    expect(server(1)).toEqual(['A', 'c', 'b'])

    // первый запрос не ждёт остальных, но и четырёх записей по одной не будет
    expect(calls.filter(a=>a.indexOf('/batch') > 0).length).toBeLessThan(3)

    phone.history.remove('c')

    wait()

    expect(tv.history.get()).toEqual(['b', 'A'])
    expect(server(1)).toEqual(['A', 'b'])
})

test('у каждого профиля своя история', async ()=>{
    let tv = await device(1), phone = await device(2)

    wait()

    tv.history.add('первый')
    wait()

    expect(phone.history.get()).toEqual([])

    tv.select(2)
    expect(tv.history.get()).toEqual([])

    tv.history.add('второй')
    wait()

    expect(phone.history.get()).toEqual(['второй'])
    expect(server(1)).toEqual(['первый'])

    tv.select(1)
    expect(tv.history.get()).toEqual(['первый'])
})

test('профиль сменили до отправки — запрос не попадёт в чужой профиль', async ()=>{
    let tv = await device(1)

    wait()

    offline = true
    tv.history.add('x')
    wait(1000)
    offline = false

    tv.select(2)
    wait()

    expect(rows).toEqual([])

    tv.select(1)
    wait()

    expect(server(1)).toEqual(['x'])
    expect(server(2)).toEqual([])
})

test('без сети изменения сохраняются и уходят после подключения', async ()=>{
    save(1, {value: 'a'})
    save(1, {value: 'b'})

    let tv = await device(1)

    wait()

    offline = true
    tv.history.remove('a')
    tv.history.add('c')
    wait(60000)

    expect(tv.history.get()).toEqual(['b', 'c'])

    offline = false
    tv.socket.open()
    wait()

    expect(tv.history.get()).toEqual(['b', 'c'])
    expect(server(1)).toEqual(['c', 'b'])
})

test('старый общий список достаётся первому профилю и отправляется, если в CUB пусто', async ()=>{
    let tv = await device(1, {search_history: '["a","b"]'})

    wait()

    expect(tv.history.get()).toEqual(['a', 'b'])
    expect(server(1)).toEqual(['b', 'a'])

    tv.select(2)
    wait()

    expect(tv.history.get()).toEqual([])
    expect(server(2)).toEqual([])
})

test('без Premium история только на устройстве, после оплаты отправляется', async ()=>{
    let tv = await device(1, {}, 0)

    wait()
    tv.history.add('a')
    wait()

    expect(rows).toEqual([])
    expect(tv.history.get()).toEqual(['a'])

    tv.premium = 30
    tv.storage.change({name: 'account_user'})
    wait()

    expect(server(1)).toEqual(['a'])
})

test('сообщение старой версии без профиля не применяется сразу, список берётся из CUB', async ()=>{
    let tv = await device(1)

    wait()

    tv.socket.message({method: 'storage', data: {name: 'search_history', value: 'чужой'}})
    save(1, {value: 'свой'})

    expect(tv.history.get()).toEqual([])

    wait()

    expect(tv.history.get()).toEqual(['свой'])
})

test('без аккаунта список общий и ничего не отправляется', async ()=>{
    let tv = await device(0)

    tv.history.add('a')
    wait()

    expect(tv.store.search_history).toBe('["a"]')
    expect(rows).toEqual([])
})

test('профиль сменили сразу после поиска — запрос уходит в свой профиль', async ()=>{
    let tv = await device(1)

    wait()
    tv.history.add('x')
    tv.select(2)
    wait()

    expect(server(1)).toEqual(['x'])
    expect(server(2)).toEqual([])
    expect(tv.history.get()).toEqual([])
})
