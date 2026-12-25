import Manifest from './manifest'
import Storage from './storage/storage'
import Markers from './markers'
import Timer from './timer'
import Hosts from './hosts'

let CHECK_TIMEOUT = 1000 * 7
let CHECK_SIZE    = 96000 // предел сервера на тело запроса — 100 КБ
let RETRY_TIME    = 1000 * 60
let GOOD_SCORE    = 3

let connected = true
let searching = false
let again     = false
let last_time = 0
let retry

function init(){
    Timer.add(1000 * 60 * 15, ()=>{
        search()
    })

    // Обычные запросы перестали проходить — не ждём 15 минут
    Hosts.onBlock((link)=>{
        if(link.mirror != Manifest.cub_domain) return

        let passed = Math.abs(Date.now() - last_time)

        clearTimeout(retry)

        // Проверяем не чаще раза в минуту
        if(passed >= RETRY_TIME) search()
        else retry = setTimeout(search, RETRY_TIME - passed)
    })

    window.addEventListener('online', ()=>{
        Hosts.reset()

        search()
    })
}

/**
 * Редирект на живое зеркало
 * @param {string} to ссылка на зеркало
 */
function redirect(to){
    let domain = to.replace(/http:\/\/|https:\/\//, '')

    // Состояние хостов собрано для прежнего протокола, на новом они могут отвечать иначе
    if(to.split('://')[0] != Manifest.cub_alive.split('://')[0]) Hosts.reset()

    Storage.set('cub_domain', domain, true)
    Storage.set('cub_alive', to, true)

    console.log('Mirrors', 'redirect to', to)
}

function status(online){
    connected = online

    if(online) Markers.normal('mirrors')
    else Markers.error('mirrors')

    clearTimeout(retry)

    if(!online){
        // Не ответило ни одно зеркало: скорее всего, нет интернета, поэтому сбои зеркалам не засчитываем
        Hosts.reset()

        retry = setTimeout(search, RETRY_TIME)
    }
}

/**
 * Учесть результат проверки хоста. Состояние хостов ведём только для протокола, которым сейчас пользуемся
 */
function track(url, answered){
    let parts = url.split('://')

    if(parts[0] == Manifest.cub_alive.split('://')[0]) Hosts.checked(parts[1], answered)
}

function randomString(size){
    let result = Math.random() + ''

    while(result.length < size) result += Math.random().toString(36).slice(2)

    return size ? result.slice(0, size) : result
}

/**
 * Проверить, что зеркало возвращает отправленную строку
 * @param {string} url ссылка для проверки
 * @param {number} size длина строки, 0 — короткая
 * @param {function} call функция обратного вызова с результатом проверки
 */
function check(url, size, call){
    let random = randomString(size)

    $.ajax({
        url: url + '/api/checker',
        type: 'POST',
        data: {
            data: random
        },
        dataType: 'text',
        timeout: CHECK_TIMEOUT,
        success: (str)=>{
            call(str == random)
        },
        error: ()=>{
            call(false)
        }
    })
}

/**
 * Проверить, что каталог на поддомене tmdb. отдаёт данные
 */
function checkCatalog(url, call){
    $.ajax({
        url: url.replace('://', '://tmdb.') + '/?sort=releases&results=20&page=1',
        type: 'GET',
        dataType: 'json',
        timeout: CHECK_TIMEOUT,
        success: (json)=>{
            call(Boolean(json && json.results))
        },
        error: ()=>{
            call(false)
        }
    })
}

/**
 * Полная проверка зеркала. Короткий ответ проходит и там, где соединение зависает после первых килобайт,
 * поэтому проверяем ещё и длинный ответ, и поддомен каталога.
 * @param {string} url ссылка на зеркало
 * @param {function} call получает оценку: 0 — не отвечает, 1 — только короткий ответ, +2 — длинный ответ, +1 — каталог
 */
function rate(url, call){
    check(url, 0, (answered)=>{
        if(!answered) return call(0)

        let score = 1
        let wait  = 2

        let done = (add)=>{
            score += add

            if(--wait == 0) call(score)
        }

        check(url, CHECK_SIZE, (full)=>done(full ? 2 : 0))

        checkCatalog(url, (full)=>{
            track(url.replace('://', '://tmdb.'), full)

            done(full ? 1 : 0)
        })
    })
}

/**
 * Найти лучшее зеркало по протоколу, первое полностью исправное возвращается сразу
 * @param {string} protocol протокол для проверки
 * @returns {Promise<{url: string, score: number}>} адрес зеркала и его оценка
 */
function find(protocol){
    return new Promise((resolve)=>{
        let mirrors = Manifest.cub_mirrors_allowed
        let pending = mirrors.length
        let best    = {url: '', score: 0}

        mirrors.forEach((mirror)=>{
            rate(protocol + mirror, (score)=>{
                track(protocol + mirror, score > 0)

                if(score > best.score) best = {url: protocol + mirror, score}

                if(--pending == 0 || score > GOOD_SCORE) resolve(best)
            })
        })
    })
}

/**
 * Проверяем оба протокола сразу, но используем HTTP только при отказе всех HTTPS-зеркал.
 */
function findAny(){
    let https = find('https://')

    // Со страницы HTTPS запросы по HTTP запрещены
    if(window.location.protocol == 'https:') return https

    let http = find('http://')

    return https.then(best=>best.url ? best : http)
}

/**
 * Вернуться на зеркало, которое пользователь выбрал сам, если оно снова полностью исправно
 * @param {function} call вызывается после проверки
 */
function restore(call){
    let prefer = Storage.get('cub_domain_prefer', '')

    if(!prefer || prefer == Manifest.cub_domain || Manifest.cub_mirrors_allowed.indexOf(prefer) == -1) return call()

    let current = Manifest.cub_alive

    rate('https://' + prefer, (score)=>{
        if(score >= GOOD_SCORE && Manifest.cub_alive == current){
            // Паузу хост получил до восстановления
            Hosts.reset()

            redirect('https://' + prefer)
        }

        call()
    })
}

/**
 * Пользователь выбрал зеркало или режим в меню разработчика
 */
function choose(){
    Storage.set('cub_domain_prefer', Manifest.cub_domain, true)
    Storage.set('cub_alive', 'https://' + Manifest.cub_domain, true)

    Hosts.reset()

    if(searching) again = true
    else search()
}

/**
 * Полностью проверить текущее зеркало и сменить его, если есть зеркало лучше
 */
function search(){
    if(!window.lampa_settings.mirrors || searching) return

    searching = true
    last_time = Date.now()

    let current = Manifest.cub_alive

    let finish = (online)=>{
        searching = false

        status(online)

        // Пока проверяли, пользователь выбрал другое зеркало
        if(again){
            again = false

            search()
        }
    }

    rate(current, (score)=>{
        console.log('Mirrors', 'check:', current, 'score:', score)

        let secure = current.indexOf('https://') == 0

        // Каталог мог не ответить, но его запросы сами уйдут на другое зеркало
        if(score >= GOOD_SCORE && secure) return restore(()=>finish(true))

        findAny().then((best)=>{
            let better = best.score > score || (!secure && best.score >= GOOD_SCORE && best.url.indexOf('https://') == 0)

            // Пока искали, пользователь мог выбрать зеркало сам
            if(better && Manifest.cub_alive == current) redirect(best.url)

            finish(score > 0 || best.score > 0)
        })
    })
}

/**
 * Загрузочная задача для проверки живых зеркал и редиректа на лучшее живое
 * @param {function} call функция обратного вызова
 */
function task(call){
    if(!window.lampa_settings.mirrors) return call && call()

    // Если кто-то изменил зеркало, то нужно проверить его живое ли оно
    if(Manifest.cub_alive.indexOf(Manifest.cub_domain) == -1) {
        Storage.set('cub_alive', 'https://' + Manifest.cub_domain, true)
    }

    check(Manifest.cub_alive, 0, (answered)=>{
        console.log('Mirrors', 'first check:', Manifest.cub_alive, 'status:', answered)

        if(answered){
            if(call) call()

            // Полная проверка не задерживает запуск
            search()
        }
        else{
            searching = true
            last_time = Date.now()

            findAny().then((best)=>{
                searching = false

                if(best.url) redirect(best.url)

                status(Boolean(best.url))

                if(call) call()
            })
        }
    })
}

export default {
    init,
    task,
    choose,
    connected: ()=>connected
}
