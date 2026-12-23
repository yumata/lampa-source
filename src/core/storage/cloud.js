import Permit from '../account/permit'
import Manifest from '../manifest'
import Reguest from '../../utils/reguest'
import Utils from '../../utils/utils'

/**
 * Обмен списками с хранилищем CUB. Всё, что просят загрузить или записать почти одновременно, уходит одним запросом.
 * Если сервер так не умеет (404), списки и изменения идут по одному, как раньше
 */

let WAIT_LOAD = 1000         // сколько собирать списки в один запрос
let WAIT_SAVE = 300          // сколько собирать изменения
let RETRY     = 1000 * 60    // повтор записи, если нет сети
let PAUSE     = 600          // между одиночными записями: CUB принимает 120 запросов в минуту
let LISTS     = 25           // списков за запрос
let BATCH     = 50           // изменений за запрос
let SIZE      = 80000        // CUB принимает до 100 КБ
let QUEUE     = 500          // больше не копим

let network = new Reguest()
let single  = false  // сервер не знает запросов пачкой

let loads   = []
let saves   = []
let sending = false
let load_timer
let save_timer

function request(path, profile, success, error, post){
    network.silent(Utils.protocol() + Manifest.cub_domain + '/api/storage/' + path, success, error, post, {
        timeout: 15000,
        headers: {
            token: Permit.token,
            profile
        }
    })
}

function account(){
    return Permit.account.id || Permit.account.email
}

/**
 * Загрузить список
 * @param {{name:string, type:string, full:boolean, profile:integer}} list - full: весь список, иначе 50 последних
 * @param {function} success - данные списка
 * @param {function} error
 * @param {boolean} [urgent] - не ждать остальных
 */
function load(list, success, error, urgent){
    loads.push({list, success, error})

    if(urgent) clearTimeout(load_timer)
    else if(loads.length > 1) return

    load_timer = setTimeout(startLoad, urgent ? 0 : WAIT_LOAD)
}

function startLoad(){
    let rest = loads

    loads = []

    if(!Permit.token) return rest.forEach(item=>item.error({}))

    if(single) return rest.forEach(loadOne)

    while(rest.length){
        let part  = []
        let names = []
        let next  = []

        // в одном запросе — списки одного профиля, каждый один раз
        rest.forEach(item=>{
            let fits = item.list.profile == rest[0].list.profile && names.indexOf(item.list.name) == -1 && part.length < LISTS

            if(fits) names.push(item.list.name)

            ;(fits ? part : next).push(item)
        })

        loadPart(part)

        rest = next
    }
}

function loadPart(part){
    request('all', part[0].list.profile, (result)=>{
        let data = result && result.secuses && result.data || {}

        part.forEach(item=>{
            if(data[item.list.name]) item.success(data[item.list.name])
            else item.error({})
        })
    }, (e)=>{
        if(e && e.status == 404){
            single = true

            part.forEach(loadOne)
        }
        else part.forEach(item=>item.error(e))
    }, {
        json: JSON.stringify(part.map(item=>{
            return {name: item.list.name, type: item.list.type, full: Boolean(item.list.full)}
        }))
    })
}

function loadOne(item){
    request('data/' + encodeURIComponent(item.list.name) + '/' + item.list.type + (item.list.full ? '?full=true' : ''), item.list.profile, (result)=>{
        if(result && result.data) item.success(result.data)
        else item.error({})
    }, item.error)
}

/**
 * Записать изменение
 * @param {integer} profile - в какой профиль
 * @param {{id:string, name:string, value:any, remove:boolean, clean:boolean}} params
 * @param {function} [done] - записано
 * @param {function} [fail] - не записано. Если функция есть, повторяет тот, кто вызвал, иначе повторим сами
 */
function save(profile, params, done, fail){
    if(!Permit.token) return fail && fail()

    let data = {id: params.id, name: params.name, value: params.value}

    if(params.remove) data.remove = true
    if(params.clean)  data.clean  = true

    // Важно только последнее изменение значения
    if(!done) saves = saves.filter(a=>a.done || a.profile != profile || a.data.clean || a.key !== keyOf(data))

    saves.push({profile, data, done, fail, key: keyOf(data), account: account()})

    if(saves.length > QUEUE) saves.shift()

    if(!sending) schedule(WAIT_SAVE)
}

function keyOf(data){
    return JSON.stringify([data.name, data.id || data.value])
}

function schedule(time){
    clearTimeout(save_timer)

    save_timer = setTimeout(flush, time)
}

/**
 * Отправить накопленное
 */
function flush(){
    if(sending) return

    clearTimeout(save_timer)

    // Вышли или вошли в другой аккаунт — чужое не отправляем
    saves = saves.filter(a=>{
        let own = Permit.token && a.account === account()

        if(!own && a.fail) a.fail()

        return own
    })

    if(!saves.length) return

    let part = []
    let rest = []
    let size = 0

    saves.forEach(item=>{
        let length = encodeURIComponent(JSON.stringify(item.data)).length

        // одно изменение берём всегда, а за пропущенным не берём ничего из того же профиля, чтобы не нарушить порядок
        let fits = !part.length || (item.profile == part[0].profile && !single && !rest.some(a=>a.profile == item.profile) && part.length < BATCH && size + length < SIZE)

        if(fits) size += length + 10

        ;(fits ? part : rest).push(item)
    })

    saves   = rest
    sending = true

    let finish = (time)=>{
        sending = false

        if(saves.length) schedule(time)
    }

    request(single ? 'update' : 'batch', part[0].profile, (result)=>{
        part.forEach(item=>{
            if(result && result.secuses) item.done && item.done()
            else item.fail && item.fail()
        })

        finish(single ? PAUSE : WAIT_SAVE)
    }, (e)=>{
        let status = e && e.status

        if(status == 404 && !single){
            single = true
            saves  = part.concat(saves)

            return finish(0)
        }

        // 429 — лимит запросов. Остальные ошибки 4xx повтор не исправит
        let again = !(status >= 400 && status < 500) || status == 429

        // Пока ждали ответ, это же значение могли изменить
        if(again) saves = part.filter(item=>!item.fail && !saves.some(a=>a.profile == item.profile && a.key === item.key)).concat(saves)

        part.forEach(item=>item.fail && item.fail())

        finish(again ? RETRY : PAUSE)
    }, {
        json: JSON.stringify(single ? part[0].data : part.map(item=>item.data))
    })
}

export default {
    load,
    save,
    flush
}
