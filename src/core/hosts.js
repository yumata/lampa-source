import Manifest from './manifest'

/**
 * Состояние адресов CUB. Учёт ведётся отдельно по хосту (tmdb.cub.best и cub.best) и по пути на нём:
 * зеркало бывает доступно, а отдельные адреса на нём — нет.
 */

let HOST_FAILS = 3
let PATH_FAILS = 2
let PAUSES     = [1000 * 60, 1000 * 60 * 5, 1000 * 60 * 15]
let TRIAL_TIME = 1000 * 30
let MAX_STATES = 300

let states   = {}
let count    = 0
let on_block = null

/**
 * Разобрать ссылку на зеркало CUB
 * @param {string} url
 * @returns {{protocol: string, host: string, mirror: string, sub: string, rest: string, path: string}|null} null, если ссылка ведёт не на CUB
 */
function parse(url){
    let found = /^(https?:\/\/)([^\/?#]+)(.*)$/i.exec(url || '')

    if(!found) return null

    let host   = found[2].toLowerCase()
    let mirror = Manifest.cub_mirrors.filter(m=>host == m || host.slice(-m.length - 1) == '.' + m)[0]

    if(!mirror) return null

    return {
        protocol: found[1].toLowerCase(),
        host,
        mirror,
        sub: host.slice(0, -mirror.length),
        rest: found[3],
        // Номера в пути не различаем: /reactions/get/movie_1 и /reactions/get/movie_2 — один адрес
        path: found[3].split(/[?#]/)[0].replace(/\d+/g, '0')
    }
}

function get(key){
    if(!states[key]){
        if(count >= MAX_STATES){
            states = {}
            count  = 0
        }

        states[key] = {fails: 0, level: 0, until: 0, trial: 0, live: false}

        count++
    }

    return states[key]
}

function blocked(key){
    let state = states[key]
    let now   = Date.now()

    if(!state || !state.until) return false

    // Часы телевизора могли перевести назад
    if(state.until - now > PAUSES[PAUSES.length - 1]) state.until = now

    if(now < state.until) return true

    // Пауза прошла: пропускаем один пробный запрос, остальные ждут его результата
    return state.trial > 0 && now >= state.trial && now - state.trial < TRIAL_TIME
}

function pause(key){
    let state = get(key)

    state.until = Date.now() + PAUSES[state.level]
    state.level = Math.min(state.level + 1, PAUSES.length - 1)
    state.fails = 0
    state.trial = 0
    state.live  = false
}

function failKey(key, limit){
    if(states[key] && states[key].until && Date.now() < states[key].until) return false

    let state = get(key)

    state.fails++
    state.live = false

    // Пробный запрос после паузы не прошёл — снова пауза, уже длиннее
    if(state.until || state.fails >= limit){
        pause(key)

        return true
    }

    return false
}

function successKey(key){
    let state = get(key)

    state.fails = 0
    state.level = 0
    state.until = 0
    state.trial = 0
    state.live  = true
}

/**
 * Запрос не прошёл: нет ответа или вместо сервера ответил кто-то другой
 */
function fail(url){
    let link = parse(url)

    // Нет сети у самого устройства, зеркала ни при чём
    if(!link || (typeof navigator !== 'undefined' && navigator.onLine === false)) return

    failKey(link.host + link.path, PATH_FAILS)

    if(failKey(link.host, HOST_FAILS)){
        console.log('Hosts', 'paused:', link.host)

        if(on_block) on_block(link)
    }
}

/**
 * Сервер ответил
 */
function success(url){
    let link = parse(url)

    if(!link) return

    successKey(link.host)

    // Исправные пути не храним, их слишком много
    if(states[link.host + link.path]) successKey(link.host + link.path)
}

/**
 * Записать результат проверки хоста. Удачная проверка не снимает паузу: её снимает только настоящий запрос
 */
function checked(host, answered){
    let paused = states[host] && states[host].until && Date.now() < states[host].until

    if(!answered) paused || pause(host)
    else if(!states[host] || !states[host].until) get(host).live = true
}

/**
 * Насколько хост подходит для запроса: 0 — отвечал, 1 — неизвестно, 2 — был на паузе, 3 — на паузе
 */
function rank(link, mirror){
    let host = link.sub + mirror
    let path = host + link.path

    if(blocked(host) || blocked(path)) return 3
    if((states[host] && states[host].until) || (states[path] && states[path].until)) return 2
    if(states[host] && states[host].live) return 0

    // О поддомене ничего не известно — судим по основному домену
    if(!states[host] && link.sub){
        if(blocked(mirror)) return 3
        if(states[mirror] && states[mirror].live) return 0
    }

    return 1
}

/**
 * Выбрать зеркало для запроса
 * @param {string} url ссылка на CUB
 * @param {string[]} tried зеркала, которые для этого запроса уже пробовали
 * @param {boolean} only_free не брать зеркала на паузе
 * @returns {string} зеркало или пустая строка
 */
function pick(url, tried = [], only_free = false){
    let link = parse(url)

    if(!link) return ''

    let list = Manifest.cub_mirrors_allowed.filter((m, i, all)=>tried.indexOf(m) == -1 && all.indexOf(m) == i).map((mirror, index)=>{
        return {mirror, index, rank: rank(link, mirror)}
    })

    // Своё зеркало меняем только когда оно на паузе
    let own = list.filter(a=>a.mirror == link.mirror)[0]

    if(own){
        own.index = -1

        if(own.rank < 3) own.rank = -1
    }

    list.sort((a, b)=>a.rank - b.rank || a.index - b.index)

    if(!list.length || (only_free && list[0].rank == 3)) return ''

    let host = link.sub + list[0].mirror

    ;[host, host + link.path].forEach(key=>{
        if(states[key] && states[key].until && !blocked(key)) states[key].trial = Date.now()
    })

    return list[0].mirror
}

/**
 * Та же ссылка на другом зеркале
 */
function replace(url, mirror){
    let link = parse(url)

    return link ? link.protocol + link.sub + mirror + link.rest : url
}

/**
 * Забыть накопленные сбои, например когда у устройства снова появилась сеть
 */
function reset(){
    states = {}
    count  = 0
}

function onBlock(call){
    on_block = call
}

export default {
    parse,
    fail,
    success,
    checked,
    pick,
    replace,
    reset,
    onBlock
}
