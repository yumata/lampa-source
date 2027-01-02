import Parser from '../../core/api/sources/parser'
import Storage from '../../core/storage/storage'
import TitleParser from '../../components/torrents/parser'
import {torrentHeaders} from './torrent_headers'
import Utils from '../../utils/utils'
import Torserver from '../torserver'

const videoFile = /\.(?:asf|wmv|divx|avi|mp4|m4v|mov|3gp|3g2|mkv|trp|tp|mts|mpg|mpeg|dat|vob|rm|rmvb|m2ts|ts|webm)$/i
const normal = value => typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g,' ') : ''
const infoHash = value => typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value) ? value.toLowerCase() : ''
const fileName = path => path.split(/[\\/]/).pop()
const abortError = () => Object.assign(new Error('Torrent choice cancelled'),{name:'AbortError'})

function checkAbort(signal){
    if(signal?.aborted) throw abortError()
}

function serverURL(value){
    if(!value) return null
    try{
        const base = new URL(value.replace(/\/+$/,'') + '/')
        if(/^https?:$/.test(base.protocol) && !base.username && !base.password && !base.hash && !base.search) return base
    }catch(e){}
    return null
}

function server(){
    return serverURL(Torserver.url())
}

export function supportsTorrents(context){
    return typeof fetch === 'function' && typeof AbortController === 'function' &&
        !!context.card && !!context.catalog && !!context.mediaId &&
        (context.mediaType === 'movie' || (context.mediaType === 'tv' &&
            Number.isInteger(context.season) && context.season > 0 &&
            Number.isInteger(context.episode) && context.episode > 0)) && !!server()
}

async function jsonRequest(url, signal, base, body, timeout = 12000){
    checkAbort(signal)
    if(!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error('Invalid torrent URL')

    const onServer = base && url.origin === base.origin && url.pathname.startsWith(base.pathname)
    const headers = onServer ? torrentHeaders(url.href,base.href) : {}
    if(body) headers['Content-Type'] = 'application/json'
    const controller = new AbortController()
    const abort = () => controller.abort()
    signal?.addEventListener('abort',abort,{once:true})
    const timer = setTimeout(abort,timeout)
    try{
        const response = await fetch(url.href,{signal:controller.signal, headers, redirect:'error', cache:'no-store',
            credentials:onServer ? 'same-origin' : 'omit', method:body ? 'POST' : 'GET',
            body:body ? JSON.stringify(body) : undefined})
        if(!response.ok) throw new Error('Torrent request failed (' + response.status + ')')
        const result = body?.action === 'set' ? undefined : await response.json()
        checkAbort(signal)
        return result
    }finally{
        signal?.removeEventListener('abort',abort)
        clearTimeout(timer)
    }
}

function torrentRequest(base, body, signal){
    return jsonRequest(new URL('torrents',base),signal,base,body)
}

function storedMovie(entry){
    try{
        return JSON.parse(entry.data).movie
    }catch(e){
        return null
    }
}

function imdbId(value){
    const id = /^(?:tt)?0*([1-9]\d*)$/i.exec(String(value ?? '').trim())
    return id ? id[1] : ''
}

function sameMovie(movie, context){
    if(!movie || (movie.media_type || (movie.name || movie.original_name ? 'tv' : 'movie')) !== context.mediaType) return false
    const expectedImdb = imdbId(context.card.imdb_id || context.card.external_ids?.imdb_id)
    const foundImdb = imdbId(movie.imdb_id)
    if(expectedImdb && foundImdb && expectedImdb !== foundImdb) return false
    if((movie.source || 'tmdb') === context.catalog && movie.id) return String(movie.id) === context.mediaId
    return !!expectedImdb && foundImdb === expectedImdb
}

function searchType(item){
    if(item.media_type === 'movie' || item.media_type === 'tv') return item.media_type
    const categories = item.Categories || item.Category
    if(!Array.isArray(categories)) return ''
    const types = new Set(categories.map(value => Math.floor(Number(value?.id ?? value) / 1000)))
    if(types.has(2) === types.has(5)) return ''
    return types.has(2) ? 'movie' : 'tv'
}

function searchMatches(item, context){
    const type = searchType(item)
    if(type && type !== context.mediaType) return false

    // A title query can return another work. Use only IDs supplied by the indexer.
    const expectedImdb = imdbId(context.card.imdb_id || context.card.external_ids?.imdb_id)
    const foundImdb = imdbId(item.Imdb ?? item.ImdbId ?? item.imdbId)
    const tmdb = item.Tmdb ?? item.TmdbId ?? item.tmdbId
    const sameCatalog = context.catalog === 'tmdb' && tmdb > 0 && type === context.mediaType
    if(sameCatalog && String(tmdb) !== context.mediaId) return false
    if(expectedImdb && foundImdb) return expectedImdb === foundImdb
    return sameCatalog
}

function magnetHash(link){
    const values = new URL(link.replace(/&amp;/g,'&')).searchParams.getAll('xt')
    const btih = values.filter(value => /^urn:btih:/i.test(value))
    if(btih.length !== 1) return ''
    const hash = btih[0].slice(9)
    if(infoHash(hash)) return infoHash(hash)
    if(!/^[a-z2-7]{32}$/i.test(hash)) return ''

    // Convert a base32 BTIH to the hexadecimal hash returned by TorrServer.
    let result = '', buffer = 0, bits = 0
    for(const char of hash.toUpperCase()){
        buffer = (buffer << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char)
        bits += 5
        while(bits >= 4){
            bits -= 4
            result += ((buffer >> bits) & 15).toString(16)
        }
    }
    return result
}

function episodeMatches(title, context){
    const pattern = /(?:^|[^a-z0-9])(?:s(\d{1,2})[ ._-]*e(\d{1,3})|(\d{1,2})x(\d{1,3}))(?!\d)/gi
    const pair = pattern.exec(title)
    if(!pair || pattern.test(title)) return false
    // A combined episode or range is not an independent file for either episode.
    const rest = title.slice(pair.index + pair[0].length)
    if(/^[ ._]*(?:(?:[-–—+&][ ._]*(?:e[ ._]*)?\d{1,3})(?![a-z0-9])|[ex][ ._]*\d)/i.test(rest)) return false
    return Number(pair[1] || pair[3]) === context.season && Number(pair[2] || pair[4]) === context.episode
}

// Season packs may label the range in the release name. Resolve a single
// exact file only after a manual selection, never during discovery.
function seasonPack(title, context){
    const season = /(?:^|[ ([])0*(\d{1,2})\s+сезон\s*:\s*(\d{1,3})\s*[-–]\s*(\d{1,3})\s+сери[ияй]/i.exec(title)
    return !!season && Number(season[1]) === context.season &&
        Number(season[2]) <= context.episode && Number(season[3]) >= context.episode
}

function unconfirmedPack(item,context){
    if(context.mediaType !== 'tv' || context.menu === 'next' || searchType(item)==='movie' ||
        imdbId(item.Imdb ?? item.ImdbId ?? item.imdbId) ||
        Number(item.Tmdb ?? item.TmdbId ?? item.tmdbId)>0 || !seasonPack(item.Title,context)) return false
    const original = normal(context.card.original_name || context.card.original_title)
    return !!original && item.Title.split('/').some(part=>normal(part) === original)
}

function pickFile(files, context){
    const videos = files.filter(file => typeof file?.path === 'string' && videoFile.test(file.path))
    const matches = context.mediaType === 'movie' ? videos : videos.filter(file => episodeMatches(fileName(file.path),context))
    if(matches.length !== 1) return null
    const file = matches[0]
    return Number.isInteger(file.id) && file.id > 0 && file.length > 0 &&
        videos.filter(video => video.id === file.id).length === 1 ? file : null
}

function edition(title){
    const name = normal(title).replace(/[._-]/g,' ')
    if(/\bdirector['’]?s cut\b/.test(name)) return 'Director’s Cut'
    if(/\bextended(?: cut| edition)?\b/.test(name)) return 'Extended'
    if(/\btheatrical(?: cut| edition)?\b/.test(name)) return 'Theatrical'
    return ''
}

function compatibleEdition(context, candidateEdition){
    const current = edition(context.edition)
    return !current || !candidateEdition || current === candidateEdition
}

function hints(title, context){
    title = title.replace(/_/g,' ')
    const range = /\b(?:HDR(?:10\+?)?|HLG|Dolby[ ._-]Vision|DV)\b/i.test(title) ? 'HDR' :
        /\bSDR\b/i.test(title) ? 'SDR' : ''
    const label = /\b(\d{3,4}p|4K|UHD)\b/i.exec(title)?.[1].toLowerCase() || ''
    const resolution = /^(4k|uhd)$/.test(label) ? '2160p' : label
    const voices = new Map(TitleParser.voices(title).map(name => [normal(name),name]))
    const voice = voices.size === 1 ? voices.values().next().value : voices.get(normal(context.voice))
    return {voice:voice || '', quality:{mode:'fixed', resolution, range}}
}

function pause(signal){
    checkAbort(signal)
    return new Promise((resolve,reject) => {
        const abort = () => {
            clearTimeout(timer)
            reject(abortError())
        }
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort',abort)
            resolve()
        },1000)
        signal?.addEventListener('abort',abort,{once:true})
    })
}

async function selectedFiles(base, candidate, context, signal){
    const {hash, title, link} = candidate
    let selected
    if(link){
        selected = await torrentRequest(base,{action:'add', link, title:'[LAMPA] ' + title, category:context.mediaType,
            save_to_db:!candidate.unconfirmed && Storage.get('torrserver_savedb') === true,
            data:candidate.unconfirmed ? undefined : JSON.stringify({lampa:true,movie:Utils.clearCard(context.card)})},signal)
    }
    for(let attempt = 0; attempt < 15; attempt++){
        if(!selected) selected = await torrentRequest(base,{action:'get',hash},signal)
        if(infoHash(selected?.hash) !== hash) throw new Error('Torrent hash changed')
        const movie = storedMovie(selected)
        if((movie || !link) && !sameMovie(movie,context)) throw new Error('Torrent card changed')
        if(Array.isArray(selected.file_stats) && selected.file_stats.length) return selected.file_stats
        selected = null
        if(attempt < 14) await pause(signal)
    }
    throw new Error('Torrent file list unavailable')
}

function verifiedQuality(video){
    const color = normal(video.Colorimetry)
    const transfer = normal(video.Transfer)
    const hdr = video.IsDolbyVision || /^(pq|hlg)$/.test(video.VideoTransfer)
    const sdr = /^(bt601|bt709|smpte170m|srgb|iec61966-2-1|gamma22|gamma28)$/.test(transfer || color)
    const level = Utils.resolutionToQuality(video.Width,video.Height)
    return {mode:'fixed',resolution:level ? level + 'p' : '',range:hdr ? 'HDR' : sdr ? 'SDR' : ''}
}

function streamURL(base, hash, file, audio, gst){
    const path = gst ? 'gst/' + hash + '/master.m3u8' :
        'stream/' + encodeURIComponent(fileName(file.path))
    const url = new URL(path,base)
    if(!gst) url.searchParams.set('link',hash)
    url.searchParams.set('index',file.id)
    if(gst) url.searchParams.set('audio',audio)
    return gst ? url.href : url.href + '&play'
}

async function resolveTorrent(base, context, candidate, choice, signal){
    checkAbort(signal)
    if(server()?.href !== base.href) throw new Error('Torrent server changed')
    const files = await selectedFiles(base,candidate,context,signal)
    const file = pickFile(files,context)
    if(!file || (candidate.file && (candidate.file.id !== file.id || candidate.file.path !== file.path))){
        throw new Error('Torrent file unavailable or ambiguous')
    }

    const fileEdition = edition(fileName(file.path))
    if(!compatibleEdition(context,fileEdition) || (choice.edition && fileEdition && choice.edition !== fileEdition)){
        throw new Error('Torrent edition changed')
    }
    const {hash} = candidate
    const url = new URL('gst/' + hash + '/probe',base)
    url.searchParams.set('index',file.id)
    const probe = await jsonRequest(url,signal,base)
    const videos = probe.Tracks?.filter(track => track.Type === 'video')
    const duration = probe.DurationNS / 1e9
    if(videos?.length !== 1 || !(videos[0].Width > 0 && videos[0].Height > 0) ||
        !Number.isFinite(duration) || duration <= 0){
        throw new Error('Invalid torrent probe')
    }
    const quality = verifiedQuality(videos[0])
    if(['resolution','range'].some(key => choice.quality[key] && choice.quality[key] !== quality[key])){
        throw new Error('Torrent quality changed')
    }

    const audio = probe.Tracks.filter(track => track.Type === 'audio')
    const hint = normal(choice.voice)
    const expected = hint || normal(context.voice)
    const matches = audio.filter(track => expected && normal(track.Title) === expected)
    const track = matches.length === 1 ? matches[0] : !hint && audio.length === 1 ? audio[0] : null
    const gst = Storage.field('torrserver_gts') === true
    if(!track || !Number.isInteger(track.Index) || track.Index < 0 ||
        audio.filter(entry => entry.Index === track.Index).length !== 1 || (!gst && audio.length > 1)){
        throw new Error('Torrent audio track unavailable')
    }
    if(server()?.href !== base.href) throw new Error('Torrent server changed')

    const resolved = {...choice, verified:true, quality, fileId:file.id, audio:track.Index,
        voice:track.Title || '', edition:fileEdition || choice.edition}
    const stream = streamURL(base,hash,file,track.Index,gst)

    // TorrServer does not grant per-viewer ownership of a torrent. Leave its
    // lifetime to the server, even after cancellation following an add.
    return {choice:resolved, duration, playData:{
        url:stream, card:context.card, season:context.season, episode:context.episode,
        title:fileName(file.path), torrent_hash:hash, id:file.id, voice_name:resolved.voice,
        choiceSource:{sourceKey:choice.sourceKey, voice:resolved.voice, quality, hash,
            fileId:file.id, audio:track.Index, edition:resolved.edition, url:stream},
        viewed:time => {
            if(Storage.field('torrserver_tracktimecode') && server()?.href === base.href &&
                Number.isFinite(time) && time >= 0){
                return jsonRequest(new URL('viewed',base),null,base,
                    {action:'set',hash,file_index:file.id,timecode:Math.floor(time)}).catch(() => {})
            }
        }
    }}
}

function search(context, base, signal){
    const type = Storage.field('parser_torrent_type')
    if(!Storage.field('parser_use') || !['jackett','prowlarr','torrserver'].includes(type)) return Promise.resolve([])
    const title = context.card.original_title || context.card.original_name || context.card.title || context.card.name
    if(!title) return Promise.resolve([])
    const suffix = context.mediaType === 'tv' ? ' S' + String(context.season).padStart(2,'0') : ''
    const movie = {...context.card, genres:context.card.genres || [],
        title:context.card.title || context.card.name,
        original_title:context.card.original_title || context.card.original_name}

    let timeout = 12000
    return new Promise((resolve,reject) => {
        Parser.get({search:title + suffix, movie, skipViewed:true},data => resolve(data.Results || []),reject,{
            timeout:ms => { if(ms > 0) timeout = ms },
            native:(url,done,fail) => {
                Promise.resolve().then(() => jsonRequest(new URL(url),signal,type === 'torrserver' ? base : null,
                    undefined,timeout)).then(done).catch(fail)
            }
        })
    })
}

export async function listTorrents(context, signal){
    if(!supportsTorrents(context) || signal?.aborted) return []
    const base = server()
    const known = await torrentRequest(base,{action:'list'},signal)
    if(!Array.isArray(known)) throw new Error('Invalid torrent list')
    const candidates = new Map()
    const knownHashes = new Set()
    for(const entry of known){
        const hash = infoHash(entry?.hash)
        if(!hash) continue
        knownHashes.add(hash)
        if(!sameMovie(storedMovie(entry),context) || typeof entry.title !== 'string' ||
            !compatibleEdition(context,edition(entry.title))) continue
        const file = Array.isArray(entry.file_stats) && entry.file_stats.length ? pickFile(entry.file_stats,context) : null
        if(entry.file_stats?.length ? !file : context.mediaType === 'tv' && !episodeMatches(entry.title,context)) continue
        candidates.set(hash,{hash,title:entry.title,file})
    }
    if(context.menu !== 'next' && !Array.from(candidates.keys()).some(hash => hash !== infoHash(context.hash))){
        const results = await search(context,base,signal)
        for(const item of results){
            if(!item || typeof item.Title !== 'string') continue
            const unconfirmed = !searchMatches(item,context)
            if(unconfirmed && !unconfirmedPack(item,context)) continue
            if(context.mediaType === 'tv' && !episodeMatches(item.Title,context) && !seasonPack(item.Title,context)) continue
            const link = [item.MagnetUri,item.Magnet,item.magnetUrl,item.Link].find(value => typeof value === 'string' && /^magnet:\?/i.test(value))
            const hash = link ? magnetHash(link) : ''
            if(hash && !knownHashes.has(hash) && !candidates.has(hash)) candidates.set(hash,{hash,link,title:item.Title,unconfirmed})
        }
    }
    checkAbort(signal)

    const rows = []
    for(const candidate of candidates.values()){
        const {hash,title,file} = candidate
        if(hash === infoHash(context.hash) && context.menu !== 'next') continue
        const version = edition(title)
        if(!compatibleEdition(context,version)) continue
        const choice = {id:hash, sourceKey:hash, sourceName:title.replace(/^\[LAMPA\]\s*/i,''), kind:'torrent',
            hash, fileId:file?.id, edition:version || undefined, verified:false, saved:!candidate.link, unconfirmed:!!candidate.unconfirmed,
            mediaId:context.mediaId, catalog:context.catalog, mediaType:context.mediaType,
            season:context.season, episode:context.episode, ...hints(title,context)}
        choice.resolve = signal => resolveTorrent(base,context,candidate,choice,signal)
        rows.push(choice)
    }
    return rows
}
