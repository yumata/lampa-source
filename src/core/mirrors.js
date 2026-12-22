import Manifest from './manifest'
import Storage from './storage/storage'
import Markers from './markers'
import Timer from './timer'

let connected = true

function init(){
    Timer.add(1000 * 60 * 15, ()=>{
        task()
    })
}

/**
 * Редирект на живое зеркало
 * @param {string} to ссылка на зеркало
 */
function redirect(to){
    let domain = to.replace(/http:\/\/|https:\/\//, '')

    Storage.set('cub_domain', domain, true)
    Storage.set('cub_alive', to, true)

    console.log('Mirrors', 'redirect to', to)
}

/**
 * Найти первое ответившее зеркало по протоколу
 * @param {string} protocol протокол для проверки
 * @returns {Promise<string>} адрес зеркала или пустая строка
 */
function find(protocol){
    return new Promise((resolve)=>{
        let mirrors = Manifest.cub_mirrors
        let pending = mirrors.length

        mirrors.forEach((mirror)=>{
            check(protocol + mirror, (answered)=>{
                if(answered) resolve(protocol + mirror)
                else if(--pending == 0) resolve('')
            })
        })
    })
}

/**
 * Проверить живое зеркало по ссылке и вернуть результат
 * @param {string} url ссылка для проверки
 * @param {function} call функция обратного вызова с результатом проверки
 */
function check(url, call){
    let random = Math.random() + ''

    $.ajax({
        url: url + '/api/checker',
        type: 'POST',
        data: {
            data: random
        },
        dataType: 'text',
        timeout: 1000 * 7,
        success: (str)=>{
            if(str == random) call(true)
            else call(false)
        },
        error: ()=>{
            call(false)
        }
    })
}

/**
 * Загрузочная задача для проверки живых зеркал и редиректа на первое живое
 * @param {function} call функция обратного вызова
 */
function task(call){
    if(!window.lampa_settings.mirrors) return call && call()

    connected = true

    // Если кто-то изменил зеркало, то нужно проверить его живое ли оно
    if(Manifest.cub_alive.indexOf(Manifest.cub_domain) == -1) {
        Storage.set('cub_alive', 'https://' + Manifest.cub_domain, true)
    }

    check(Manifest.cub_alive, (answered)=>{
        console.log('Mirrors', 'first check:', Manifest.cub_alive, 'status:', answered)

        if(answered){
            if(call) call()
        }
        else{
            // Проверяем оба протокола сразу, но используем HTTP только при отказе всех HTTPS-зеркал.
            let https = find('https://')
            let http  = find('http://')

            https.then(url=>url || http).then((url)=>{
                if(url){
                    redirect(url)

                    Markers.normal('mirrors')
                }
                else{
                    connected = false

                    Markers.error('mirrors')
                }

                if(call) call()
            })
        }
    })
}

export default {
    init,
    task,
    connected: ()=>connected
}
