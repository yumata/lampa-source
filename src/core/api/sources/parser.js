import Storage from '../../storage/storage'
import Utils from '../../../utils/utils'
import Reguest from '../../../utils/reguest'
import Lang from '../../lang'
import Search from '../../../interaction/search/global'
import Activity from '../../../interaction/activity/activity'
import Torrent from '../../../interaction/torrent'
import Torserver from '../../../interaction/torserver'
import Platform from '../../platform'
import CardParser from '../../../interaction/card_parser/card_parser'

let network = new Reguest()

const TMDB_GENRE_ANIMATION = 16
const ANIME_LANGUAGES = ['ja', 'zh']

function isAnimeMovie(movie){
    return ANIME_LANGUAGES.includes(movie.original_language)
        && (movie.genres || []).some(g => g.id == TMDB_GENRE_ANIMATION)
}

function init(){
    Storage.set('parser_torrent_type', Storage.get('parser_torrent_type') || 'jackett')

    let source = {
        title: Lang.translate('title_parser'),
        search: (params, oncomplete)=>{
            get({
                search: decodeURIComponent(params.query),
                other: true,
                from_search: true
            },(json)=>{
                json.Results.sort((a,b)=>{
                    return (b.Seeders || 0) - (a.Seeders || 0)
                })
                
                json.title   = Lang.translate('title_parser')
                json.results = json.Results.slice(0,20)
                json.total   = json.Results.length
                json.total_pages = Math.ceil(json.total / 20)

                json.Results = null

                json.results.forEach((element)=>{
                    element.Title = Utils.shortText(element.Title,110)

                    element.params = {
                        createInstance: (item)=>new CardParser(item)
                    }
                })

                oncomplete(json.results.length ? [json] : [])
            },()=>{
                oncomplete([])
            })
        },
        onRecall: (data, last_query)=>{
            data[0].results.forEach((element) => {
                element.params = {
                    createInstance: (item)=>new CardParser(item)
                }
            })
        },
        onCancel: network.clear.bind(network),
        params: {
            lazy: true
        },
        onMore: (params, close)=>{
            close()

            Activity.push({
                url: '',
                title: Lang.translate('title_torrents'),
                component: 'torrents',
                search: params.query,
                from_search: true,
                page: 1
            })
        },
        onSelect: (params, close)=>{
            Torrent.start(params.element, {
                title: params.element.Title
            })

            Torrent.back(params.line.toggle.bind(params.line))
        }
    }

    function addSource(){
        let reg = Platform.is('android') ? true : Torserver.url()

        if(Storage.field('parse_in_search') && reg) Search.addSource(source)
    }

    Storage.listener.follow('change',(e)=>{
        if(e.name == 'parse_in_search' || e.name == 'torrserver_url' || e.name == 'torrserver_url_two' || e.name == 'torrserver_use_link'){
            Search.removeSource(source)

            addSource()
        }
    })

    addSource()
}

function parserLinks(type){
    if(type == 'jackett'){
        return [
            {url: Storage.field('jackett_url').replace('jacred.xyz','jac.red'), key: Storage.field('jackett_key'), rank: 0},
            {url: Storage.field('jackett_url_two').replace('jacred.xyz','jac.red'), key: Storage.field('jackett_key_two'), rank: 1}
        ]
    }
    else if(type == 'prowlarr'){
        return [
            {url: Storage.field('prowlarr_url'), key: Storage.field('prowlarr_key'), rank: 0},
            {url: Storage.field('prowlarr_url_two'), key: Storage.field('prowlarr_key_two'), rank: 1}
        ]
    }
    else return []
}

function selectParserLinks(type){
    let use   = Storage.field('parser_use_link') || 'one'
    let links = parserLinks(type)

    if(use == 'one') return links[0] && links[0].url ? [links[0]] : []
    if(use == 'two') return links[1] && links[1].url ? [links[1]] : []

    return links.filter(l=>l && l.url)
}

function resultKey(item){
    if(item.MagnetUri) return 'm:' + item.MagnetUri
    if(item.downloadUrl) return 'm:' + item.downloadUrl

    let size    = item.Size || item.size || ''
    let tracker = item.Tracker || ''
    let hash    = item.hash || Utils.hash((item.Title || '') + size + tracker)

    return 'h:' + hash + '|' + size + '|' + tracker
}

function mergeResults(items){
    let map = new Map()

    items.forEach(item=>{
        let key  = resultKey(item)
        let prev = map.get(key)

        if(!prev) map.set(key, item)
        else{
            let prev_rank = typeof prev.source_rank == 'number' ? prev.source_rank : 0
            let next_rank = typeof item.source_rank == 'number' ? item.source_rank : 0

            if(next_rank < prev_rank) {
                map.set(key, item)
            }
            else if(next_rank == prev_rank){
                let prev_time = prev.checked_at || 0
                let next_time = item.checked_at || 0

                if(next_time > prev_time) map.set(key, item)
            }
        }
    })

    return Array.from(map.values())
}

// A caller can supply a request scoped to its own lifetime.
function get(params = {}, oncomplete, onerror, request = network){
    function complete(data){
        oncomplete(data)
    }

    function error(e){
        onerror(e)
    }

    if(Storage.field('parser_torrent_type') == 'jackett'){
        let links = selectParserLinks('jackett')

        if(links.length){
            let calls = links.map(link=>{
                return (done, fail)=>{
                    let base = Utils.checkEmptyUrl(link.url)

                    let ignore = false//params.from_search && !base.match(/\d+\.\d+\.\d+/g)

                    if(ignore) fail('')
                    else jackett(params, base, link.key, link.rank, done, fail, request)
                }
            })

            if(calls.length == 1) calls[0](complete, error)
            else{
                let results = []
                let pending = calls.length
                let success = false
                let first_error

                calls.forEach((call, index)=>{
                    call((json)=>{
                        results[index] = json
                        success = true

                        if(--pending == 0){
                            let merged = mergeResults([].concat(...results.map(r=>r && r.Results ? r.Results : [])))
                            complete({Results: merged})
                        }
                    },(e)=>{
                        results[index] = null
                        first_error = first_error || e

                        if(--pending == 0){
                            if(success){
                                let merged = mergeResults([].concat(...results.map(r=>r && r.Results ? r.Results : [])))
                                complete({Results: merged})
                            }
                            else error(first_error || '')
                        }
                    })
                })
            }
        }
        else{
            error(Lang.translate('torrent_parser_set_link') + ': Jackett')
        }
    } 
    else if(Storage.field('parser_torrent_type') == 'prowlarr'){
        let links = selectParserLinks('prowlarr')

        if(links.length){
            let calls = links.map(link=>{
                return (done, fail)=>{
                    let base = Utils.checkEmptyUrl(link.url)
                    prowlarr(params, base, link.key, link.rank, done, fail, request)
                }
            })

            if(calls.length == 1) calls[0](complete, error)
            else{
                let results = []
                let pending = calls.length
                let success = false
                let first_error

                calls.forEach((call, index)=>{
                    call((json)=>{
                        results[index] = json
                        success = true

                        if(--pending == 0){
                            let merged = mergeResults([].concat(...results.map(r=>r && r.Results ? r.Results : [])))
                            complete({Results: merged})
                        }
                    },(e)=>{
                        results[index] = null
                        first_error = first_error || e

                        if(--pending == 0){
                            if(success){
                                let merged = mergeResults([].concat(...results.map(r=>r && r.Results ? r.Results : [])))
                                complete({Results: merged})
                            }
                            else error(first_error || '')
                        }
                    })
                })
            }
        } 
        else {
            error(Lang.translate('torrent_parser_set_link') + ': Prowlarr')
        }
    } 
    else if(Storage.field('parser_torrent_type') == 'torrserver'){
        let torr_link = Storage.field(Storage.field('torrserver_use_link') == 'two' ? 'torrserver_url_two' : 'torrserver_url')

        if(torr_link){
            torrserver(params, Utils.checkEmptyUrl(torr_link), complete, error, request)
        } else {
            error(Lang.translate('torrent_parser_set_link') + ': TorrServer')
        }
    }
}

function viewed(hash){
    let view  = Storage.cache('torrents_view', 5000, [])

    return view.indexOf(hash) > -1
}

function jackett(params = {}, base_url, api_key, source_rank, oncomplete, onerror, request){
    request.timeout(1000 * Storage.field('parse_timeout'))

    let u = base_url + '/api/v2.0/indexers/'+(Storage.field('jackett_interview') == 'healthy' ? 'status:healthy' : 'all')+'/results?apikey='+(api_key || '')+'&Query='+encodeURIComponent(params.search)

    if(!params.from_search){
        let genres = params.movie.genres.map((a)=>{
            return a.name
        })

        if(!params.clarification){
            u = Utils.addUrlComponent(u,'title='+encodeURIComponent(params.movie.title))
            u = Utils.addUrlComponent(u,'title_original='+encodeURIComponent(params.movie.original_title))
        }

        u = Utils.addUrlComponent(u,'year='+encodeURIComponent(((params.movie.first_air_date || params.movie.release_date || '0000') + '').slice(0,4)))
        u = Utils.addUrlComponent(u,'is_serial='+(params.movie.original_name ? '2' : params.other ? '0' : '1'))
        u = Utils.addUrlComponent(u,'genres='+encodeURIComponent(genres.join(',')))
        if(!params.global) u = Utils.addUrlComponent(u, 'Category[]=' + (params.movie.number_of_seasons > 0 ? 5000 : 2000) + (isAnimeMovie(params.movie) ? ',5070' : ''))
    }

    request.native(u,(json)=>{
        if(json.Results){
            let checked_at = Date.now()
            let jacred     = /^https?:\/\/jac\.red(?=[:\/]|$)/i.test(base_url)

            json.Results.forEach(element => {
                element.jacred      = jacred
                element.PublisTime  = Utils.strToTime(element.PublishDate)
                element.hash        = Utils.hash(element.Title)
                element.viewed      = !params.skipViewed && viewed(element.hash)
                element.size        = Utils.bytesToSize(element.Size)
                element.checked_at  = checked_at
                element.source_rank = source_rank
            })

            oncomplete(json)
        }
        else onerror(Lang.translate('torrent_parser_no_responce') + ' (' + base_url + ')')
    },(a,c)=>{
        onerror(Lang.translate('torrent_parser_no_responce') + ' (' + base_url + ')')
    })
}

// доки https://wiki.servarr.com/en/prowlarr/search#search-feed
function prowlarr(params = {}, base_url, api_key, source_rank, oncomplete, onerror, request){
    
    let q = []

    q.push({name: 'apikey', value: api_key || ''})
    q.push({name: 'query', value: params.search})

    if(!params.from_search){
        const isSerial = !!(params.movie.original_name);

        if(!params.global){
            const baseCategory = params.movie.number_of_seasons > 0 ? '5000' : '2000'
            q.push({name: 'categories', value: baseCategory})
            if(isAnimeMovie(params.movie)) q.push({name: 'categories', value: '5070'})
        }
        q.push({name: 'type', value: isSerial ? 'tvsearch' : 'search'})
    }

    let u = Utils.buildUrl(base_url, '/api/v1/search', q)

    request.timeout(1000 * Storage.field('parse_timeout'));
    request.native(u,(json)=> {
        if(Array.isArray(json)) {
            let checked_at = Date.now()
            oncomplete({
                Results: json
                    .filter((e) => e.protocol === 'torrent')
                    .map((e) => {
                        const hash = Utils.hash(e.title);
						const timeValue = Utils.strToTime(e.publishDate);

                        return {
                            Title: e.title,
                            Tracker: e.indexer,
                            Size: e.size,
                            PublishDate: Utils.strToTime(e.publishDate),
							PublisTime: timeValue,
                            Seeders: parseInt(e.seeders),
                            Peers: parseInt(e.leechers),
                            MagnetUri: e.downloadUrl,
                            Magnet: e.magnetUrl,
                            Imdb: e.imdbId,
                            Tmdb: e.tmdbId,
                            Categories: e.categories,
                            viewed: !params.skipViewed && viewed(hash),
                            checked_at,
                            source_rank,
                            hash
                        }
                    })
            })
        } else {
            onerror(Lang.translate('torrent_parser_request_error') + ' (' + JSON.stringify(json) + ')')
        }
    },
        ()=>{
        onerror(Lang.translate('torrent_parser_no_responce') + ' (' + base_url + ')')
    })
}

// TorrServer exposes two search backends:
//   /search/?query=...         — built-in rutor scraper (no setup).
//   /torznab/search/?query=... — Torznab indexer(s) configured inside TorrServer
//                                (EnableTorznabSearch + TorznabUrls). Same JSON
//                                shape (models.TorrentDetails) as /search/.
// `torrserver_search_type`: 'rutor' | 'torznab' | 'both' (default 'both').
function normalizeTorrServerSize(size){
    if(!size) return ''

    return String(size)
        .replace(/\s*(?:TCiB|TiB)\b/gi, ' TB')
        .replace(/\s*(?:GCiB|GiB)\b/gi, ' GB')
        .replace(/\s*(?:MCiB|MiB)\b/gi, ' MB')
        .replace(/\s*(?:KCiB|KiB)\b/gi, ' KB')
}

function torrserver(params = {}, base_url, oncomplete, onerror, request){
    request.timeout(1000 * Storage.field('parse_timeout'));

    let mode = Storage.field('torrserver_search_type') || 'both'

    function mapResult(e, source_rank){
        const hash = Utils.hash(e.Title);
		const timeValue = Utils.strToTime(e.CreateDate);

        // Some torznab indexers expose only a .torrent download URL via `Link`
        // and no magnet. If the link itself is a magnet URI, fall back to it.
        let magnet = e.Magnet || (/^magnet:/i.test(e.Link || '') ? e.Link : '')

        return {
            Title: e.Title,
            Tracker: e.Tracker,
            size: normalizeTorrServerSize(e.Size),
            Size: Utils.sizeToBytes(normalizeTorrServerSize(e.Size)),
            PublishDate: Utils.strToTime(e.CreateDate),
			PublisTime: timeValue,
            Seeders: parseInt(e.Seed),
            Peers: parseInt(e.Peer),
            MagnetUri: magnet,
            Imdb: e.IMDBID,
            Link: e.Link,
            viewed: !params.skipViewed && viewed(hash),
            CategoryDesc: e.Categories,
            checked_at: Date.now(),
            source_rank,
            hash
        }
    }

    function callSearch(path, done, fail){
        // The isolated player transport must use the same mount as /torrents.
        let u = params.skipViewed ? base_url.replace(/\/+$/, '') + path + '?query=' + encodeURIComponent(params.search)
            : Utils.buildUrl(base_url, path, [{name: 'query', value: params.search}])

        request.native(u,(json)=>{
            if(Array.isArray(json)) done(json)
            else fail(Lang.translate('torrent_parser_request_error') + ' (' + path + ')')
        },()=>{
            fail(Lang.translate('torrent_parser_no_responce') + ' (' + base_url + path + ')')
        })
    }

    let calls = []
    if(mode == 'rutor' || mode == 'both')   calls.push({path: '/search/',         rank: 0})
    if(mode == 'torznab' || mode == 'both') calls.push({path: '/torznab/search/', rank: 1})

    function runCall(spec, ondone, onfail){
        callSearch(spec.path, (json)=>{
            ondone(json.map((e)=>mapResult(e, spec.rank)))
        }, onfail)
    }

    if(calls.length == 1){
        runCall(calls[0], (items)=>oncomplete({Results: items}), onerror)
        return
    }

    let results = []
    let pending = calls.length
    let success = false
    let first_error

    calls.forEach((spec, index)=>{
        runCall(spec, (items)=>{
            results[index] = items
            success = true

            if(--pending == 0){
                let merged = mergeResults([].concat(...results.filter(Boolean)))
                oncomplete({Results: merged})
            }
        },(err)=>{
            results[index] = null
            first_error = first_error || err

            if(--pending == 0){
                if(success){
                    let merged = mergeResults([].concat(...results.filter(Boolean)))
                    oncomplete({Results: merged})
                }
                else onerror(first_error || '')
            }
        })
    })
}

function clear(){
    network.clear()
}

export default {
    init,
    get,
    jackett,
    clear
}
