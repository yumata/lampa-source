import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest'

let state = vi.hoisted(()=>({ calls: [], permit: {} }))

vi.mock('../src/core/account/permit', ()=>({ default: state.permit }))
vi.mock('../src/core/account/api', ()=>({ default: { url: ()=>'https://cub.test/api/' } }))
vi.mock('../src/utils/reguest', ()=>({
    default: function(){
        this.silent = (url, success, error, post, params)=>{
            state.calls.push({url, success, error, post, params})
        }
    }
}))

let AUD = 'api.example.com'
let MIN = 1000 * 60

let get

function login(id, token){
    state.permit.account = id ? {id, token} : {}
    state.permit.token   = id ? token : undefined
    state.permit.access  = Boolean(id)
}

// ответ CUB на запрос номер index
function answer(index, token){
    state.calls[index].success({secuses: true, token, expires_in: 1800})
}

beforeEach(async ()=>{
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'))
    vi.resetModules()

    state.calls.length = 0

    login(1, 'login-1')

    get = (await import('../src/core/account/plugin_token')).default.get
})

afterEach(()=>{
    vi.useRealTimers()
})

describe('Пропуск для плагинов', ()=>{
    test('запрос в CUB: домен в теле, вход в заголовке', async ()=>{
        let wait = get(' API.example.com ')

        expect(state.calls).toHaveLength(1)
        expect(state.calls[0].url).toBe('https://cub.test/api/integrations/token')
        expect(state.calls[0].post).toEqual({aud: AUD})
        expect(state.calls[0].params.headers).toEqual({token: 'login-1'})

        answer(0, 'pass-1')

        expect(await wait).toBe('pass-1')
    })

    test('без входа и без домена запроса нет', async ()=>{
        await expect(get('')).rejects.toEqual({decode_code: 400})
        await expect(get()).rejects.toEqual({decode_code: 400})

        login()

        await expect(get(AUD)).rejects.toEqual({decode_code: 403})

        expect(state.calls).toHaveLength(0)
    })

    test('пропуск берётся из памяти и обновляется за 2 минуты до конца', async ()=>{
        let wait = get(AUD)

        answer(0, 'pass-1')
        await wait

        vi.advanceTimersByTime(MIN * 28 - 1)

        expect(await get(AUD)).toBe('pass-1')
        expect(state.calls).toHaveLength(1)

        vi.advanceTimersByTime(1)

        wait = get(AUD)

        expect(state.calls).toHaveLength(2)
        answer(1, 'pass-2')
        expect(await wait).toBe('pass-2')
    })

    test('одновременные вызовы — один запрос, у другого сервера — свой', async ()=>{
        let same  = [get(AUD), get(AUD), get(AUD, true)]
        let other = get('other.example.com')

        expect(state.calls).toHaveLength(2)

        answer(0, 'pass-1')
        answer(1, 'pass-other')

        expect(await Promise.all(same)).toEqual(['pass-1', 'pass-1', 'pass-1'])
        expect(await other).toBe('pass-other')
    })

    test('refresh берёт новый, хотя прежний действует', async ()=>{
        let wait = get(AUD)

        answer(0, 'pass-1')
        await wait

        wait = get(AUD, true)

        expect(state.calls).toHaveLength(2)
        answer(1, 'pass-2')
        await wait

        expect(await get(AUD)).toBe('pass-2')
        expect(state.calls).toHaveLength(2)
    })

    test('часы перевели назад — пропуск берётся заново', async ()=>{
        let wait = get(AUD)

        answer(0, 'pass-1')
        await wait

        vi.setSystemTime(new Date('2026-12-17T11:00:00Z'))
        get(AUD)

        expect(state.calls).toHaveLength(2)
    })

    test('другой аккаунт не получает чужой пропуск', async ()=>{
        let wait = get(AUD)

        answer(0, 'pass-1')
        await wait

        login(2, 'login-2')

        wait = get(AUD)

        expect(state.calls[1].params.headers).toEqual({token: 'login-2'})
        answer(1, 'pass-2')
        expect(await wait).toBe('pass-2')
    })

    test('аккаунт сменили, пока ждали ответ', async ()=>{
        let first = get(AUD)

        login(2, 'login-2')

        let second = get(AUD)

        expect(state.calls).toHaveLength(2)

        answer(1, 'pass-2')
        answer(0, 'pass-1')

        await expect(first).rejects.toEqual({decode_code: 403})
        expect(await second).toBe('pass-2')
        expect(await get(AUD)).toBe('pass-2')
    })

    test('CUB заменил токен входа того же аккаунта — пропуск остаётся', async ()=>{
        let wait = get(AUD)

        login(1, 'login-1-new')
        answer(0, 'pass-1')

        expect(await wait).toBe('pass-1')
        expect(await get(AUD)).toBe('pass-1')
        expect(state.calls).toHaveLength(1)
    })

    test('ошибка доходит до плагина и не запоминается', async ()=>{
        let wait = get(AUD)

        state.calls[0].error({decode_code: 429})
        await expect(wait).rejects.toEqual({decode_code: 429})

        wait = get(AUD)
        state.calls[1].success({error: true})
        await expect(wait).rejects.toEqual({decode_code: 500})

        wait = get(AUD)
        answer(2, 'pass-1')
        expect(await wait).toBe('pass-1')
    })
})
