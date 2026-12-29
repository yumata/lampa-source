/**
 * GET-запрос, ответ которого не могут подменить плагины.
 *
 * Плагины работают в том же окне и могут заменить XMLHttpRequest, методы его прототипа или JSON.parse.
 * Этот модуль выполняется вместе с app.js, до загрузки плагинов: он запоминает исходные функции
 * и вызывает только их. Поэтому сохранять их нужно здесь, а не внутри get().
 */

let XHR   = window.XMLHttpRequest
let proto = XHR.prototype

// Привязанному call не важно, что позже сделают с Function.prototype.call и с самим прототипом
let bind   = (fn)=>Function.prototype.call.bind(fn)

let open   = bind(proto.open)
let send   = bind(proto.send)
let listen = bind(proto.addEventListener)
let parse  = JSON.parse
let array  = Array.isArray

/**
 * Найти описание свойства в цепочке прототипов
 */
function descriptor(name){
    let target = proto

    while(target){
        let found = Object.getOwnPropertyDescriptor(target, name)

        if(found) return found

        target = Object.getPrototypeOf(target)
    }
}

/**
 * Чтение свойства. В старых браузерах геттера на прототипе нет, свойство лежит в самом объекте
 */
function getter(name){
    let found = descriptor(name)

    return found && found.get ? bind(found.get) : (xhr)=>xhr[name]
}

function setter(name){
    let found = descriptor(name)

    return found && found.set ? bind(found.set) : (xhr, value)=>{ xhr[name] = value }
}

let getStatus  = getter('status')
let getText    = getter('responseText')
let setWait    = setter('timeout')

/**
 * Выполнить запрос
 * @param {String} url - адрес
 * @param {Number} timeout - время ожидания в миллисекундах
 * @param {Function} success - вызывается с текстом ответа
 * @param {Function} error - вызывается с причиной: status, network, timeout
 * @returns {void}
 */
function get(url, timeout, success, error){
    let xhr = new XHR()

    open(xhr, 'GET', url, true)

    setWait(xhr, timeout)

    listen(xhr, 'load', ()=>{
        let status = getStatus(xhr)
        let text   = getText(xhr)

        // У локальных файлов (file://) статус 0
        let local  = status === 0 && window.location.protocol == 'file:' && text

        if((status >= 200 && status < 300) || local) success(text)
        else error('status')
    })

    listen(xhr, 'error', ()=>error('network'))
    listen(xhr, 'timeout', ()=>error('timeout'))

    send(xhr)
}

export default {
    get,
    parse,
    isArray: array
}
