import Favorite from '../favorite'
import Permit from './permit'
import Socket from '../socket'
import Api from './api'
import Arrays from '../../utils/arrays'
import Utils from '../../utils/utils'
import WebWorker from '../../utils/worker'
import Platform from '../platform'
import Listener from './listener'
import Storage from '../storage/storage'
import Cache from '../../utils/cache'
import Noty from '../../interaction/noty'
import Timer from '../timer'
import Lang from '../lang'
import LoadingProgress from '../../interaction/loading_progress'

let bookmarks     = [] // имеет вид [{id, cid, card_id, type, data, profile, time},...]
let bookmarks_map = {} // имеет вид {type: {card_id: bookmark, ...}, ...}

let tracker_name  = 'account_bookmarks_sync'
let tracker_data  = {
    version: 0,
    time: 0
}

let update_timer

let push_queue   = []
let push_running = false

function processQueue(){
    if(push_running || push_queue.length === 0) return

    push_running = true

    let {method, type, card} = push_queue.shift()

    let find = bookmarks.find((elem)=>elem.card_id == card.id && elem.type == type)

    Api.load('bookmarks/' + method, {}, {
        type: type,
        data: JSON.stringify(Utils.clearCard(Arrays.clone(card))),
        card_id: card.id,
        id: find ? find.id : 0
    }).then(()=>{
        clearTimeout(update_timer)

        update_timer = setTimeout(()=>{
            update(()=>{
                Socket.send('bookmarks',{})

                Lampa.Listener.send('state:changed', {
                    target: 'favorite',
                    reason: 'update',
                    method,
                    card,
                    type
                })
            })
        }, 500)
    }).catch(()=>{
        console.warn('Account', 'bookmarks ' + method + ' fail')
    }).finally(()=>{
        push_running = false

        processQueue()
    })
}

/**
 * Запуск
 * @return {void}
 */
function init(){
    Favorite.listener.follow('add,added',(e)=>{
        push('add', e.where, e.card)
    })

    Favorite.listener.follow('remove',(e)=>{
        if(e.method == 'id') push('remove', e.where, e.card)
    })

    Storage.listener.follow('change',(e)=>{
        if(e.name == 'protocol' || (e.name == 'account_use' && e.value == 'true')) update(()=>{
            Lampa.Listener.send('state:changed', {
                target: 'favorite',
                reason: 'read'
            })
        })
    })

    Listener.follow('profile_select', ()=>{
        bookmarks = []
        bookmarks_map = {}

        // Сбрасываем трекер чтобы при смене профиля сразу получить дамп закладок
        tracker_data.time = 0
        tracker_data.version = 0

        Cache.rewriteData('other', tracker_name, tracker_data).catch((e)=>{
            console.log('Account', 'bookmarks tracker cache not reset', e.message)
        }).finally(()=>{
            update(()=>{
                Lampa.Listener.send('state:changed', {
                    target: 'favorite',
                    reason: 'profile'
                })
            })
        })
    })

    Timer.add(1000 * 60 * 5, ()=>{
        update()
    })
}

/**
 * Добавить/Удалить закладку
 * @param {String} method - add/remove
 * @param {String} type - тип закладки
 * @param {Object} card - карточка
 * @return {void}
 */
function push(method, type, card){
    if(Permit.sync){
        push_queue.push({method, type, card})

        processQueue()
    }
}

/**
 * Сохранение закладок в кэш
 * @param {number} version - версия закладок на сервере
 * @return {void}
 */
function saveToCache(version){
    Cache.rewriteData('other', 'account_bookmarks_' + Permit.account.profile.id, bookmarks).then(()=>{
        tracker_data.version = version
        tracker_data.time    = Date.now()

        Cache.rewriteData('other', tracker_name, tracker_data).catch((e)=>{})
    }).catch((e)=>{
        console.log('Account', 'bookmarks cache not saved', e.message)
    })
}

/**
 * Загрузка закладок из кэша
 * @param {function} call - вызов по окончании
 * @return {void}
 */
function loadFromCache(call){
    if(bookmarks.length) return call && call()

    Cache.getData('other', 'account_bookmarks_' + Permit.account.profile.id).then((data)=>{
        bookmarks = data && data.length ? data : []

        console.log('Account', 'bookmarks cache load:', bookmarks.length, 'data:', data ? 'yes' : 'no')

        createMap()

        if(call) call()
    }).catch(()=>{
        console.log('Account', 'bookmarks cache not load')

        if(call) call()
    })
}

function loadTrackerData(call){
    Cache.getDataAnyCase('other', tracker_name).then((data)=>{
        if(data){
            tracker_data.version = data.version || 0
            tracker_data.time    = data.time || 0
        }

        if(call) call()
    }).catch(()=>{
        if(call) call()
    })
}

/**
 * Загрузка и обновление закладок
 * @param {function} call - вызов по окончании
 * @return {void}
 */
function update(call){
    if(Permit.sync){
        console.log('Account', 'sync enabled, updating bookmarks')

        LoadingProgress.status('Bookmarks start sync')

        loadTrackerData(()=>{
            // Если с момента последнего обновления прошло больше 15 дней, то загружаем дамп
            if(tracker_data.time < Date.now() - 1000 * 60 * 60 * 24 * 15){
                console.log('Account', 'bookmarks start full update', tracker_data.version)

                LoadingProgress.status('Bookmarks loading full dump')

                Api.load('bookmarks/dump', {dataType: 'text'}).then((result)=>{
                    LoadingProgress.status('Bookmarks parsing dump')

                    // !!! WebWorker почему-то зависает на телевизорах и вылетает, пока без него
                    // Парсим текст в массив закладок
                    // WebWorker.json({
                    //     type: 'parse',
                    //     data: result
                    // },(e)=>{
                        console.log('Account', 'bookmarks dump load complete, size:', result.length)

                        let e = {data:Arrays.decodeJson(result, {})}

                        if(!e.data.bookmarks){
                            console.error('Account', 'bookmarks wrong dump format', Utils.shortText(result, 300))

                            if(call && typeof call == 'function') call()

                            return
                        }

                        console.log('Account', 'bookmarks full update complete, total:', e.data.bookmarks.length)

                        // Переводим строки с .data в объект, обновляем локальный кэш и карту
                        rawToCard(e.data.bookmarks,()=>{
                            saveToCache(e.data.version)

                            if(call && typeof call == 'function') call()
                        })
                    //})
                }).catch((e)=>{
                    LoadingProgress.status('Bookmarks no dump load, trying cache')

                    console.error('Account', 'bookmarks full update fail, trying load from cache:', 'message', e.message)

                    loadFromCache(()=>{
                        if(call && typeof call == 'function') call()
                    })
                })
            }
            // Иначе получаем только изменения с последней версии
            else{
                console.log('Account', 'bookmarks start update since', tracker_data.version)

                LoadingProgress.status('Bookmarks load from cache')
                
                loadFromCache(()=>{
                    LoadingProgress.status('Bookmarks loading changelog')

                    Api.load('bookmarks/changelog?since=' + tracker_data.version).then((result)=>{
                        LoadingProgress.status('Bookmarks applying changelog')

                        result.changelog.forEach((change)=>{
                            if(change.action == 'remove'){
                                let find = bookmarks.find((book)=>book.id == change.entity_id)

                                if(find) Arrays.remove(bookmarks, find)
                            }
                            else if(change.action == 'update'){
                                let find = bookmarks.find((book)=>book.id == change.entity_id)

                                if(find){
                                    find.time = change.updated_at

                                    Arrays.remove(bookmarks, find)
                                    Arrays.insert(bookmarks, 0, find)
                                }
                            }
                            else if(change.action == 'add'){
                                if(change.data){
                                    change.data = Utils.clearCard(Arrays.decodeJson(change.data, {}))

                                    // Если закладка уже есть, то обновляем время и двигаем ее в начало, иначе просто добавляем
                                    // !!! Надеюсь это избавит от бага с дублированием закладок при обновлении
                                    let find = bookmarks.find((book)=>book.id == change.entity_id)

                                    if(find){
                                        find.time = change.updated_at

                                        Arrays.remove(bookmarks, find)
                                        Arrays.insert(bookmarks, 0, find)
                                    }
                                    else{
                                        Arrays.insert(bookmarks, 0, change)
                                    }
                                }
                            }
                            else if(change.action == 'clear'){
                                let filter = bookmarks.filter((book)=>book.type == change.entity_id)

                                filter.forEach((book)=>Arrays.remove(bookmarks, book))
                            }
                        })

                        // Сохраняем обновленные закладки в кэш
                        saveToCache(result.version)

                        // Обновляем карту
                        createMap()

                        // Обновляем каналы на андроид тв
                        updateChannels()

                        console.log('Account', 'bookmarks update complete to version', result.version, 'changes:', result.changelog.length, 'total:', bookmarks.length)

                        if(call && typeof call == 'function') call()
                    }).catch(()=>{
                        console.warn('Account', 'bookmarks update since fail')

                        if(call && typeof call == 'function') call()
                    })
                })
            }
        })
    }
    else{
        console.log('Account', 'sync disabled')

        rawToCard([], ()=>{
            if(call && typeof call == 'function') call()
        })
    }
}

/**
 * Очистка закладок
 * @param {string} where - группа закладок для очистки
 * @return {void}
 */
function clear(where){
    if(Permit.sync){
        Api.load('bookmarks/clear', {}, {
            type: 'group',
            group: where
        }).then(()=>{
            update(()=>{
                // Оповещаем другие устройства о изменении закладок
                Socket.send('bookmarks',{}) 

                // Глобальное оповещение об изменении закладок для обновления карточек
                Lampa.Listener.send('state:changed', {
                    target: 'favorite',
                    reason: 'clear',
                    type: where
                })
            })
        }).catch(()=>{
            console.warn('Account', 'bookmarks clear fail')
        })
    }
}

/**
 * Корзина очищенной истории в CUB: «Очистить историю» не удаляет историю сразу, её можно вернуть в течение trash.days дней
 * @return {Promise} - {history — просмотров, bookmarks — закладок «История», expires — до какого времени (мс), days}
 */
function trash(){
    return Api.load('history/trash').then((result)=>result.trash || {})
}

/**
 * Вернуть очищенную историю: просмотры и закладки «История». Закладки приходят из bookmarks/changelog
 * @return {Promise} - {restored — просмотров, bookmarks — закладок}
 */
function restore(){
    // большая история возвращается дольше обычных 8 секунд
    return Api.load('history/restore', {timeout: 30000}, {}).then((result)=>{
        return new Promise((resolve)=>{
            update(()=>{
                // Оповещаем другие устройства и перерисовываем открытые экраны
                Socket.send('bookmarks',{})

                Lampa.Listener.send('state:changed', {
                    target: 'favorite',
                    reason: 'read'
                })

                resolve(result)
            })
        })
    })
}

/**
 * Получить закладки по типу
 * @param {object} params - {type}
 * @return {array} - [card, ...]
 */
function get(params){
    return bookmarks.filter(elem=>elem.type == params.type).map((elem)=>{
        return elem.data
    })
}

/**
 * Найти закладку по типу и id
 * @param {object} params - {type, id}
 * @return {object|null} - card или null
 */
function find(params){
    return bookmarks_map[params.type] ? bookmarks_map[params.type][params.id]?.data : null
}

/**
 * Получить все закладки
 * @return {array} - [card, ...]
 */
function all(){
    return bookmarks.map((elem)=>{
        return elem.data
    })
}

/**
 * Обновление каналов на андроид тв
 * @return {void}
 */
function updateChannels(){
    if(Platform.is('android') && typeof AndroidJS.saveBookmarks !== 'undefined' && bookmarks.length){
        WebWorker.json({
            type: 'stringify',
            data: bookmarks
        },(j)=>{
            AndroidJS.saveBookmarks(j.data)
        })
    }
}

/**
 * Преобразует row.data из строки в объект
 * @param {array} rows - массив закладок из БД
 * @param {function} call - вызов по окончании
 * @return {void}
 */
function rawToCard(rows, call){
    WebWorker.utils({
        type: 'account_bookmarks_parse',
        data: rows
    },(e)=>{
        bookmarks = Arrays.isArray(e.data) ? e.data : [] 

        console.log('Account', 'bookmarks rawToCard complete, total:', bookmarks.length)
        
        createMap()

        updateChannels()

        if(call) call()
    })
}

/**
 * Создаем карту закладок для быстрого поиска
 * @return {void}
 */
function createMap(){
    bookmarks_map = {}

    bookmarks.forEach((elem)=>{
        elem.data = Utils.clearCard(elem.data)

        if(!bookmarks_map[elem.type]) bookmarks_map[elem.type] = {}

        bookmarks_map[elem.type][elem.card_id] = elem
    })
}

/**
 * Синхронизация закладок из локальных на сервер
 * @param {function} callback - вызов по окончании
 * @return {void}
 */
function sync(callback){
    let file
    
    try{
        file = new File([Storage.value('favorite', '{}')], "bookmarks.json", {
            type: "text/plain",
        })
    }
    catch(e){
        console.warn('Account', 'bookmarks file create error', e.message)
    }

    if(!file){
        try{
            file = new Blob([Storage.value('favorite', '{}')], {type: 'text/plain'})
            file.lastModifiedDate = new Date()
        }
        catch(e){
            Noty.show(Lang.translate('account_export_fail'))

            console.warn('Account', 'bookmarks blob create error', e.message)
        }
    }

    if(file){
        let formData = new FormData($('<form></form>')[0])
            formData.append("file", file, "bookmarks.json")
        
        $.ajax({
            url: Api.url() + 'bookmarks/sync',
            type: 'POST',
            data: formData,
            async: true,
            cache: false,
            contentType: false,
            enctype: 'multipart/form-data',
            processData: false,
            headers: {
                token: Permit.token,
                profile: Permit.account.profile.id
            },
            success: function (j) {
                if(j.secuses){
                    Noty.show(Lang.translate('account_sync_secuses'))

                    update()
                }
                else{
                    console.error('Account', 'bookmarks sync fail response')
                }

                callback && callback()
            },
            error: function(){
                console.error('Account', 'bookmarks sync fail')

                Noty.show(Lang.translate('account_export_fail'))

                callback && callback()
            }
        })
    }
    else{
        callback && callback()

        console.error('Account', 'bookmarks no create file for sync')
    }
}

export default {
    init: Utils.onceInit(init),
    push,
    update,
    clear,
    trash,
    restore,
    get,
    all,
    sync,
    find
}