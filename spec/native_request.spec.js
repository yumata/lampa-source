import {expect, test, vi, beforeEach, afterEach} from 'vitest'

let reply, Native, original_parse = JSON.parse

class FakeXHR{
    constructor(){ this.on = {} }
    get status(){ return reply.status }
    get responseText(){ return reply.text }
    set timeout(v){ this.wait = v }
    open(method, url){ this.url = url }
    addEventListener(name, call){ this.on[name] = call }
    send(){ this.on[reply.event || 'load']() }
}

beforeEach(async ()=>{
    vi.resetModules()

    vi.stubGlobal('window', {XMLHttpRequest: FakeXHR, location: {protocol: 'https:'}})

    Native = (await import('../src/utils/native_request')).default
})

afterEach(()=>{
    JSON.parse = original_parse

    vi.unstubAllGlobals()
})

let run = ()=>{
    let result = {}

    Native.get('https://a.com/api/ad/get/preroll', 10, text=>result.text = text, reason=>result.error = reason)

    return result
}

test('подмена XMLHttpRequest, его прототипа и JSON.parse не меняет ответ', ()=>{
    let saved = Object.getOwnPropertyDescriptors(FakeXHR.prototype)
    let hooks = 0
    let hook  = ()=>{ hooks++ }

    reply = {status: 200, text: '{"ad":[1]}'}

    'open send addEventListener'.split(' ').forEach(name=>{ FakeXHR.prototype[name] = hook })

    Object.defineProperty(FakeXHR.prototype, 'responseText', {configurable: true, get: ()=>'{"ad":[]}'})
    Object.defineProperty(FakeXHR.prototype, 'status', {configurable: true, get: ()=>500})

    window.XMLHttpRequest = hook
    JSON.parse = ()=>({ad: []})

    let result = run()
    let data   = Native.parse(result.text)

    Object.defineProperties(FakeXHR.prototype, saved)

    expect(data).toEqual({ad: [1]})
    expect(hooks).toBe(0)
})

test('ошибки: статус, сеть, таймаут', ()=>{
    reply = {status: 404, text: ''}
    expect(run()).toEqual({error: 'status'})

    reply = {status: 0, text: '', event: 'error'}
    expect(run()).toEqual({error: 'network'})

    reply = {status: 0, text: '', event: 'timeout'}
    expect(run()).toEqual({error: 'timeout'})
})

test('статус 0 — успех только для file://', ()=>{
    reply = {status: 0, text: 'ok'}
    expect(run()).toEqual({error: 'status'})

    window.location.protocol = 'file:'
    expect(run()).toEqual({text: 'ok'})
})
