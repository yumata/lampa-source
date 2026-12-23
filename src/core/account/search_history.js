import Account from './account'
import Permit from './permit'
import Listener from './listener'
import Storage from '../storage/storage'
import Socket from '../socket'
import Cloud from '../storage/cloud'
import Subscribe from '../../utils/subscribe'

/**
 * История поиска. У каждого профиля своя, старые запросы в начале списка, новые в конце.
 * Главный список хранит CUB, на устройстве — его копия и очередь того, что ещё не отправлено
 */

let NAME  = 'search_history'
let LIMIT = 50          // столько же CUB отдаёт за один запрос
let FRESH = 1000 * 30   // не загружать список чаще
let BUSY  = 1000 * 5    // CUB отвечает раньше, чем записывает: после отправки дать ему время

let listener = Subscribe()

let sending = false
let loading = false
let touched = 0   // когда список последний раз менялся
let pulled  = {}  // какой список и когда загружен
let timer

function init(){
    // вход, выход, смена профиля, Premium, включение синхронизации
    Storage.listener.follow('change', (e)=>{
        if(e.name == 'account' || e.name == 'account_user' || e.name == 'account_use') schedule(100)
        if(e.name == 'account') listener.send('change')
    })

    // при запуске профиль может определиться без события account
    Listener.follow('profile_check', ()=>schedule(100))

    Socket.listener.follow('open', ()=>schedule(2000))

    Socket.listener.follow('message', (e)=>{
        if(e.method == 'storage' && e.data && e.data.name == NAME) receive(e.data)
    })

    schedule(0)
}

/**
 * Название списка текущего профиля. Без аккаунта список общий
 * @returns {string}
 */
function filename(){
    let id = Permit.access && Permit.profile.id

    return NAME + (id ? '_' + id : '')
}

function active(){
    return Boolean(Permit.sync && Permit.profile.id && Account.hasPremium())
}

/**
 * CUB не различает регистр, поэтому и здесь это один и тот же запрос
 */
function same(a, b){
    return (a + '').toLowerCase() === (b + '').toLowerCase()
}

/**
 * Поставить запрос в конец списка или убрать его
 */
function apply(list, value, remove){
    let result = list.filter(a=>!same(a, value))

    if(!remove) result.push(value)

    return result.slice(-LIMIT)
}

function read(name){
    let list = Storage.get(name, '[]')

    return Array.isArray(list) ? list : []
}

function write(name, list){
    if(JSON.stringify(read(name)) === JSON.stringify(list)) return

    Storage.set(name, list)

    listener.send('change')
}

/**
 * Список запросов текущего профиля
 * @returns {string[]}
 */
function get(){
    let name = filename()

    // Раньше список был один на все профили, он достаётся первому открытому
    if(name !== NAME && !Storage.value(name)){
        let common = read(NAME)

        if(common.length){
            Storage.set(name, common.reduce((list, value)=>apply(list, value + ''), []))
            Storage.set(NAME, [])
        }
    }

    return read(name)
}

function add(value){
    change((value + '').trim(), false)
}

function remove(value){
    change(value, true)
}

function change(value, remove){
    if(!value) return

    let name = filename()

    write(name, apply(get(), value, remove))

    if(name === NAME) return

    touched = Date.now()

    // Важно только последнее действие с этим запросом
    let queue = read(name + '_queue').filter(a=>!same(a.value, value))

    queue.push({value, remove, time: touched})

    Storage.set(name + '_queue', queue.slice(-LIMIT))

    flush()
}

/**
 * Отправить очередь текущего профиля. Неотправленное остаётся до следующего раза
 */
function flush(){
    if(sending || !active()) return

    let name    = filename()
    let profile = Permit.profile.id
    let items   = read(name + '_queue').slice()
    let wait    = items.length
    let failed  = false

    if(!wait) return

    sending = true

    let finish = ()=>{
        if(--wait) return

        sending = false

        // за это время могли добавить ещё или сменить профиль
        if(!failed) flush()
    }

    items.forEach(item=>{
        let params = {id: null, name: NAME, value: item.value}

        if(item.remove) params.remove = true

        Cloud.save(profile, params, ()=>{
            touched = Date.now()

            Storage.set(name + '_queue', read(name + '_queue').filter(a=>!(a.time === item.time && a.value === item.value)))

            // Остальным устройствам. saved — в CUB уже записано, повторно отправлять не нужно
            params.profile = profile
            params.saved   = true

            Socket.send('storage', {params})

            finish()
        }, ()=>{
            failed = true

            finish()
        })
    })
}

/**
 * Изменение с другого устройства
 */
function receive(data){
    if(!Permit.sync) return

    // Старая версия Lampa не сообщает профиль — узнаем у CUB
    if(!data.profile){
        touched = Date.now()
        pulled  = {}

        return schedule(BUSY)
    }

    if(data.profile != Permit.profile.id || !data.value) return

    let name = filename()

    // Своё ещё не отправленное действие с этим запросом новее
    if(read(name + '_queue').some(a=>same(a.value, data.value))) return

    touched = Date.now()

    write(name, apply(get(), data.value + '', data.remove))
}

function schedule(time){
    clearTimeout(timer)

    timer = setTimeout(()=>refresh(), time)
}

/**
 * Отправить накопленное и загрузить список, если он загружен давно
 * @param {boolean} [urgent] - список нужен сейчас, не ждать, пока соберутся остальные
 */
function refresh(urgent){
    if(!active()) return

    flush()

    let name    = filename()
    let started = Date.now()

    if(loading || (pulled.name === name && started - pulled.time < FRESH)) return

    if(started - touched < BUSY) return schedule(BUSY)

    loading = true

    Cloud.load({name: NAME, type: 'array_string', profile: Permit.profile.id}, (data)=>{
        loading = false

        // Пока шёл запрос, сменили профиль или изменили список
        if(name !== filename() || touched >= started) return schedule(BUSY)

        pulled = {name, time: Date.now()}

        merge(name, data)
    }, ()=>{
        loading = false
    }, urgent)
}

/**
 * Список CUB заменяет копию на устройстве, поверх него — ещё не отправленное
 * @param {string} name - название списка
 * @param {string[]} data - запросы, новые первыми
 */
function merge(name, data){
    let local = get()
    let queue = read(name + '_queue')

    // CUB об этом профиле ещё ничего не знает: отправляем то, что накопилось на устройстве
    if(!data.length && !Storage.get(name + '_synced', 'false')){
        queue = local.filter(value=>!queue.some(a=>same(a.value, value))).map(value=>{
            return {value, remove: false, time: Date.now()}
        }).concat(queue).slice(-LIMIT)

        Storage.set(name + '_queue', queue)
    }

    Storage.set(name + '_synced', true)

    let list = data.slice().reverse().reduce((result, value)=>apply(result, value + ''), [])

    write(name, queue.reduce((result, item)=>apply(result, item.value, item.remove), list))

    flush()
}

export default {
    listener,
    init,
    get,
    add,
    remove,
    refresh: ()=>refresh(true)
}
