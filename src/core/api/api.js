import Reguest from '../../utils/reguest'
import Favorite from '../favorite'
import Utils from '../../utils/utils'
import Progress from '../../utils/progress'
import Arrays from '../../utils/arrays'
import Storage from '../storage/storage'
import TMDB from './sources/tmdb'
import CUB  from './sources/cub'
import Manifest from '../manifest'
import Lang from '../lang'
import LineModule from '../../interaction/items/line/module/module'

/**
 * Источники
 */
let sources = {
    tmdb: TMDB,
    cub: CUB
}

/**
 * Чтоб не переписали их
 */
Object.defineProperty(sources, 'tmdb', { get: ()=> TMDB })
Object.defineProperty(sources, 'cub', { get: ()=> CUB })

let network = new Reguest()

/**
 * Получить источник
 * @param {{source:string}} params 
 * @returns {class}
 */
function source(params){
    return params.source && sources[params.source] ? sources[params.source] : sources.tmdb
}

function availableDiscovery(){
    let list   = []
    let active = Storage.get('source','tmdb')

    for(let key in sources){
        console.log('Api','discovery check:',key, sources[key].discovery ? true : false, typeof sources[key].discovery)

        if(sources[key].discovery) {
            if (key === active) list.splice(0, 0, sources[key].discovery())
            else list.push(sources[key].discovery())
        }
    }

    return list
}

/**
 * Главная страница
 * @param {{source:string}} params 
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function main(params = {}, oncomplete, onerror){
    return source(params).main(params, oncomplete, onerror)
}

/**
 * Категория
 * @param {{url:string, source:string}} params 
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function category(params = {}, oncomplete, onerror){
    return source(params).category(params, oncomplete, onerror)
}

/**
 * Просмотр карточки
 * @param {{id:string, source:string, method:string, card:{}}} params 
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function full(params = {}, oncomplete, onerror){
    source(params).full(params, oncomplete, onerror)
}

/**
 * Главный поиск
 * @param {{query:string}} params 
 * @param {function} oncomplete
 */
function search(params = {}, oncomplete){
    TMDB.search(params, (json)=>{
        let result = {
            movie: json.find(a=>a.type == 'movie'),
            tv: json.find(a=>a.type == 'tv')
        }

        oncomplete(result)
    }, ()=>{
        oncomplete({})
    })
}

/**
 * Что-то старое, надо проверить
 * @param {object} params
 * @param {function} oncomplete 
 */
function menuCategory(params = {}, oncomplete){
    source(params).menuCategory(params, oncomplete)
}

/**
 * Информация об персоне
 * @param {{id:integer, source:string}} params 
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function person(params = {}, oncomplete, onerror){
    source(params).person(params, oncomplete, onerror)
}

/**
 * Жанры
 * @param {object} params 
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function genres(params = {}, oncomplete, onerror){
    TMDB.genres(params, oncomplete, onerror)
}

/**
 * Компания
 * @param {{id:integer}} params 
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function company(params = {}, oncomplete, onerror){
    TMDB.company(params, oncomplete, onerror)
}

/**
 * Полная категори
 * @param {{page:integer, url:string, source:string}} params 
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function list(params = {}, oncomplete, onerror){
    source(params).list(params, oncomplete, onerror)
}

/**
 * Получить список категорий для каталога в меню
 * @param {{source:string}} params 
 * @param {function} oncomplete 
 */
function menu(params = {}, oncomplete){
    source(params).menu(params, oncomplete)
}

/**
 * Сезоны
 * @param {{id:integer, source:string}} tv 
 * @param {[1,2,3]} from - список сезонов 1,3,4...
 * @param {function} oncomplete 
 */
function seasons(tv, from, oncomplete){
    source(tv).seasons(tv, from, oncomplete)
}

/**
 * Коллекции 
 * @param {object} params 
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function collections(params, oncomplete, onerror){
    source(params).collections(params, oncomplete, onerror)
}

/**
 * Закладки
 * @param {{page:integer, type:string}} params 
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function favorite(params = {}, oncomplete, onerror){
    let data = {}

    data.results = Favorite.get(params)

    if(params.filter){
        data.results = data.results.filter(a=>{
            return params.filter == 'tv' ? a.name : !a.name
        })
    }

    data.total_pages = Math.ceil(data.results.length / 20)
    data.page = Math.min(params.page, data.total_pages)

    let offset = data.page - 1

    data.results = data.results.slice(20 * offset,20 * offset + 20)

    if(data.results.length) oncomplete(data)
    else onerror()
}

/**
 * Релизы
 * @param {function} oncomplete 
 * @param {function} onerror 
 */
function releaseTmdbCard(card, oncomplete){
    if(!card.imdb_id) return oncomplete(card)

    let method = 'find/' + card.imdb_id + '?external_source=imdb_id'

    TMDB.get(method, {}, (data)=>{
        let movie = data.movie_results && data.movie_results[0]
        let tv    = data.tv_results && data.tv_results[0]
        let tmdb  = card.name || card.original_name || card.first_air_date ? tv || movie : movie || tv

        if(tmdb){
            tmdb.source = 'tmdb'
            tmdb.imdb_id = card.imdb_id
            tmdb.imdb_rating = card.imdb_rating
            tmdb.kp_rating = card.kp_rating
            tmdb.release_quality = card.release_quality
        }

        oncomplete(tmdb || card)
    }, ()=>{
        oncomplete(card)
    }, {life: 60 * 24 * 7})
}

function releaseTmdbCards(items, oncomplete){
    let result = []
    let index = 0
    let active = 0
    let limit = 4

    function next(){
        if(index >= items.length && active == 0) return oncomplete(result)

        while(active < limit && index < items.length){
            let position = index
            let card = items[index]

            index++
            active++

            releaseTmdbCard(card, (tmdb)=>{
                result[position] = tmdb
                active--
                next()
            })
        }
    }

    next()
}

function relise(params, oncomplete, onerror){
    network.silent(Utils.protocol() + 'tmdb.'+Manifest.cub_domain+'?sort=releases&results=20&page='+params.page,(data)=>{
        data = Utils.addSource(data, 'cub')

        if(data.results && data.results.length){
            releaseTmdbCards(data.results, (results)=>{
                data.results = results

                oncomplete(data)
            })
        }
        else oncomplete(data)
    }, onerror)
}

/**
 * Shuffles the parts from `shift`. Rows added to the screen later (ContentRows, `row_late`)
 * move the start, so the rows above it are not shuffled.
 */
function shuffleParts(parts, shift){
    let start = shift
    let late  = -1

    while(late !== 0){
        late   = parts.slice(0, start).filter(p=>p && p.row_late).length - (start - shift)
        start += late
    }

    Arrays.shuffleArrayFromIndex(parts, start)
}

function partKeywords(parts, type, shift = 0, filter = [], req_params = {}){
    if(shift == 0) shift = parts.length

    return (call)=>{
        if(['movie','tv'].indexOf(type) == -1) return call()

        call()

        TMDB.keywords[type].filter(keyword=>filter.indexOf(keyword.id) == -1).forEach(keyword=>{
            parts.push(partKeyword(keyword, type, req_params))
        })

        shuffleParts(parts, shift)
    }
}

function partKeyword(keyword, type, req_params = {}){
    return (call)=>{
        let u = 'discover/' + type
            u = Utils.addUrlComponent(u, 'with_keywords='+keyword.id)

        if(req_params.orig_lang) u = Utils.addUrlComponent(u, 'with_original_language='+req_params.orig_lang)
        if(req_params.genres && u.indexOf('with_genres') == -1)  u = Utils.addUrlComponent(u, 'with_genres='+req_params.genres)

        TMDB.get(u, {}, (result)=>{
            result.title = Lang.translate(keyword.title)

            call(result)
        }, call, {life: 60 * 24 * 7})
    }
}

/**
 * Части с популярными актерами/режиссерами
 * @param {array} parts 
 * @param {number} parts_limit
 * @param {string} type 'movie' или 'tv'
 * @param {number} shift - сдвиг для перемешивания
 * @return {function}
 */
function partPersons(parts, parts_limit, type, shift = 0){
    if(shift == 0) shift = parts.length
    
    return (call)=>{
        if(['movie','tv'].indexOf(type) == -1) return call()

        TMDB.get('person/popular',{},(json)=>{
            call()

            if(!json.results) return

            json.results.sort((a,b)=>a.popularity - b.popularity)

            let filtered = json.results.filter(p=>p.known_for_department && p.known_for)

            let persons = filtered.filter(p=>(p.known_for_department || '').toLowerCase() == 'acting' && p.known_for.length).slice(0,10)

            persons.forEach((person_data,index)=>{
                let event = (call_inner)=>{
                    person({only_credits: type, id: person_data.id},(result)=>{
                        if(!result.credits) return call_inner()

                        let items = (result.credits[type] || []).filter(m=>m.backdrop_path && m.vote_count > 20)

                        if(type == 'tv') items = items.filter(m=>!(m.genre_ids.indexOf(10767) >= 0 || m.genre_ids.indexOf(10763) >= 0))

                        items.sort((a,b)=>{
                            let da = a.release_date || a.first_air_date
                            let db = b.release_date || b.first_air_date

                            if(db > da) return 1
                            else if(db < da) return -1
                            else return 0
                        })

                        let src  = person_data.profile_path ? TMDB.img(person_data.profile_path,'w90_and_h90_face') : person_data.img || './img/actor.svg'

                        call_inner({
                            title: person_data.name,
                            icon_img: src,
                            results: items.length > 5 ? items.slice(0,20) : [],
                            params: {
                                module: LineModule.toggle(LineModule.MASK.base, 'Icon', 'More')
                            }
                        })
                    })
                }

                parts.push(event)
            })

            shuffleParts(parts, shift)
        },call, {life: 60 * 24 * 3})
    }
}

/**
 * Загрузка частей с ограничением
 * @param {array} parts 
 * @param {number} parts_limit 
 * @param {function} partLoaded 
 * @param {function} partEmpty
 * @return {void}
 */
function partNext(parts, parts_limit, partLoaded, partEmpty){
    let pieces = parts.filter(p=>typeof p == 'function' && !p.part_taken).slice(0,0 + parts_limit)

    if(pieces.length){
        let progress = new Progress()

        // Rows added later (ContentRows) need to know which parts the screen has taken
        pieces.forEach(piece=>piece.part_taken = true)

        progress.append(pieces)

        progress.start((result)=>{
            for(let i = 0; i < pieces.length; i++){
                let name = pieces[i].row_name

                // The line keeps its row name, so a late row can be put next to it
                if(name && result[i] && typeof result[i] == 'object') result[i].row_name = name

                parts[parts.indexOf(pieces[i])] = {part_loaded: true, row_name: name}
            }

            let data = result.filter(r=>r && r.results && r.results.length)

            if(data.length){
                if(data.length < 3){
                    partNext(parts, parts_limit, (more_data)=>{
                        data = data.concat(more_data)

                        partLoaded(data)
                    }, ()=>{
                        partLoaded(data)
                    })
                }
                else partLoaded(data)
            }
            else partNext(parts, parts_limit, partLoaded, partEmpty)
        })
    }
    else partEmpty()
}

/**
 * Очистить
 */
function clear(){
    for(let i in sources) sources[i].clear()

    network.clear()
}

function img(){
    return TMDB.img.apply(TMDB, arguments)
}

export default {
    main,
    img,
    full,
    list,
    genres,
    category,
    search,
    clear,
    company,
    person,
    favorite,
    seasons,
    screensavers: TMDB.screensavers,
    relise,
    menu,
    collections,
    menuCategory,
    sources,
    availableDiscovery,
    partPersons,
    partNext,
    partKeyword,
    partKeywords
}
