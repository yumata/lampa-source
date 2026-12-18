import Permit from './permit'
import Api from './api'
import Reguest from '../../utils/reguest'

// За сколько секунд до конца срока брать новый пропуск: запрос плагина должен успеть дойти до его сервера
let RESERVE = 120

let ready   = {} // aud → {token, user, time, life} полученные пропуска, только в памяти
let waiting = {} // aud → {user, promise} запросы в пути

function userId(){
    return Permit.account.id || Permit.account.email
}

/**
 * Действует ли полученный пропуск. Срок считаем от момента запроса: часы телевизора часто врут,
 * сравнивать их с exp внутри пропуска нельзя. Часы перевели назад — сколько прошло, неизвестно, берём новый
 */
function actual(item){
    let passed = Date.now() - item.time

    return item.user === userId() && passed >= 0 && passed < item.life
}

function load(aud, user){
    return new Promise((resolve, reject)=>{
        let time = Date.now()

        // свой Reguest, а не Api.load: Api.clear() отменяет все запросы общего, и плагин не дождался бы ответа
        let network = new Reguest()

        network.silent(Api.url() + 'integrations/token', (result)=>{
            // пока ждали ответ, вышли или сменили аккаунт — чужой пропуск не отдаём
            if(!Permit.access || userId() !== user) return reject({decode_code: 403})

            if(!result || !result.token) return reject({decode_code: 500})

            ready[aud] = {
                token: result.token,
                user: user,
                time: time,
                life: ((parseInt(result.expires_in) || 0) - RESERVE) * 1000
            }

            resolve(result.token)
        }, reject, {aud: aud}, {
            headers: {
                token: Permit.token
            },
            timeout: 8000
        })
    })
}

/**
 * Пропуск CUB для сервера плагина: короткоживущий JWT, по которому сервер проверяет, что запрос от вошедшего пользователя,
 * и ставит ему лимит. Токен аккаунта для этого не нужен и передавать его никуда нельзя.
 * Вызывать перед каждым запросом к своему серверу: пропуск хранится в памяти и сам обновляется
 * @param {string} aud - домен сервера плагина без протокола, порта и пути: 'api.example.com'
 * @param {boolean} refresh - взять новый, даже если прежний ещё действует (сервер плагина его не принял)
 * @returns {Promise<string>} ошибка — объект с decode_code: 403 или 700 — нет входа в CUB, 400 — неверный домен, 429 — слишком часто
 */
function get(aud, refresh){
    aud = ((aud || '') + '').trim().toLowerCase()

    if(!Permit.access) return Promise.reject({decode_code: 403})
    if(!aud) return Promise.reject({decode_code: 400})

    let user = userId()

    if(!refresh && ready[aud] && actual(ready[aud])) return Promise.resolve(ready[aud].token)

    // несколько вызовов подряд ждут один запрос
    if(waiting[aud] && waiting[aud].user === user) return waiting[aud].promise

    let wait = {user: user}

    let done = ()=>{
        if(waiting[aud] === wait) delete waiting[aud]
    }

    waiting[aud] = wait

    wait.promise = load(aud, user)
    wait.promise.then(done, done)

    return wait.promise
}

export default {
    get
}
