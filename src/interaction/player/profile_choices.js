import Torserver from '../torserver'
import {torrentHeaders} from './torrent_headers'
import {normalize} from './choices'

function fileSource(ctx,url = ctx.originalUrl || ctx.url){
    const base = new URL(Torserver.url().replace(/\/+$/,'')+'/')
    const source = new URL(url)
    if(!/^https?:$/.test(base.protocol) || base.username || base.password || base.search || base.hash ||
        source.username || source.password || source.origin !== base.origin ||
        !source.pathname.startsWith(base.pathname)) return
    const route = source.pathname.slice(base.pathname.length)
    const gst = route === 'gst/'+ctx.hash+'/master.m3u8'
    if(route.startsWith('stream/')){
        if(source.searchParams.get('link')?.toLowerCase() !== ctx.hash.toLowerCase()) return
    }
    else if(!gst) return
    const index = source.searchParams.get('index')
    if(!/^[1-9]\d*$/.test(index) || (ctx.fileId != null && index !== String(ctx.fileId))) return
    const audio = gst ? source.searchParams.get('audio') : null
    return {base:new URL('gst/',base).href,fileId:Number(index),audio:/^\d+$/.test(audio) ? Number(audio) : null}
}

export function supportsProfiles(ctx){
    if(!/^[0-9a-f]{40}$/i.test(ctx.hash) || ctx.quality?.range === 'HDR' ||
        typeof fetch !== 'function' || typeof crypto === 'undefined' ||
        typeof crypto.getRandomValues !== 'function') return false
    try{ return !!fileSource(ctx) }catch(e){ return false }
}

async function request(url,signal,manifest=false){
    const headers = torrentHeaders(url,Torserver.url())
    const response = await fetch(url,{signal,headers,credentials:'same-origin',redirect:'error',cache:'no-store'})
    if(!response.ok) throw Object.assign(new Error('Profile request failed'),{status:response.status})
    return manifest ? response.text() : response.json()
}

export function taskId(master,manifest,hash){
    const line = manifest.split(/\r?\n/).map(s=>s.trim()).find(s=>s && !s.startsWith('#'))
    const child = new URL(line,master)
    const parent = new URL('../',master)
    const id = child.pathname.split('/').slice(-2)[0]
    if(!manifest.startsWith('#EXTM3U') || !id || !id.startsWith(hash+'..') ||
        !/^[\w-]+$/.test(id.slice(hash.length+2)) || child.origin !== parent.origin ||
        child.pathname !== parent.pathname+id+'/video.m3u8') throw new Error('Invalid profile playlist')
    return id
}

function sessionId(){
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    return Array.from(bytes,n=>('0'+n.toString(16)).slice(-2)).join('')
}

function profileTarget(ctx, choice, base, duration){
    const sid = sessionId()
    let owned
    return {
        choice,duration,
        async open(signal){
            const master = new URL(ctx.hash+'/master.m3u8',base)
            const params = {index:ctx.fileId,audio:choice.audio,profile:choice.quality.profileId,sid}
            Object.keys(params).forEach(key=>master.searchParams.set(key,params[key]))
            const url = master.href
            // The real HLS client must reopen the same task, also in native mode.
            const manifest = await request(url,signal,true)
            owned = taskId(url,manifest,ctx.hash)
            return {url,voice_name:choice.voice,hls_type:'hlsjs',viewed:ctx.original?.viewed,choiceSource:{
                hash:ctx.hash,fileId:ctx.fileId,audio:choice.audio,url:ctx.originalUrl || ctx.url,
                original:Object.assign({},ctx.original),sourceKey:choice.sourceKey,voice:choice.voice,quality:choice.quality
            }}
        },
        async release(){
            if(!owned) return
            const id = owned
            owned = null
            try{ await request(base+'remove?id='+encodeURIComponent(id)) }
            catch(error){ if(error.status !== 404){owned=id;throw error} }
        }
    }
}

export async function listProfiles(ctx,signal){
    if(!supportsProfiles(ctx)) return []
    const rows = []
    if(ctx.quality?.profileId && ctx.original && ctx.menu==='quality'){
        const local = {mediaId:ctx.mediaId,mediaType:ctx.mediaType,catalog:ctx.catalog,
            season:ctx.season,episode:ctx.episode,sourceKey:ctx.sourceKey,kind:'local',id:'original',
            verified:true,voice:ctx.original.voice_name || ctx.original.choiceSource?.voice,
            quality:ctx.original.choiceSource?.quality || {mode:'fixed'}}
        local.resolve = async()=>({choice:local,playData:ctx.original})
        rows.push(local)
    }
    try{
        return rows.concat(await variants(ctx,signal))
    }catch(error){
        if(!rows.length || signal.aborted) throw error
        // Returning to an unmodified file does not need the profile API.
        return rows
    }
}

async function variants(ctx,signal){
    const {base,fileId} = fileSource(ctx)
    const settings = await request(base+'settings',signal)
    if(!settings.built_in || !settings.profiles_enabled) return []
    const root = base+ctx.hash+'/'
    const suffix = '?index='+fileId
    const info = await request(root+'profiles'+suffix,signal)
    if(info.auth_required && !base.startsWith('https:')) return []
    if(!info.profiles?.length) return []
    const probe = await request(root+'probe'+suffix,signal)
    const audioTracks = probe.Tracks.filter(t=>t.Type === 'audio')
    const tracks = audioTracks.filter(t=>info.audio.includes(t.Index))
    const voice = normalize(ctx.voice)
    let choices = audioTracks.length ? tracks : [null]
    if(ctx.menu !== 'next'){
        const selectedAudio = fileSource({...ctx,fileId},ctx.url)?.audio
        const matches = tracks.filter(t=>selectedAudio != null ? t.Index===selectedAudio :
            voice ? normalize(t.Title)===voice : t.Index===ctx.audio)
        const track = matches.length===1 ? matches[0] :
            !voice && tracks.length===1 && selectedAudio==null && ctx.audio==null ? tracks[0] : null
        if(!track && (info.audio.length || voice || audioTracks.length)){
            if(voice || selectedAudio!=null || ctx.audio!=null || ctx.menu!=='quality' || !tracks.length) return []
            choices = tracks
        }
        else choices = ctx.menu==='tracks' ? tracks.filter(t=>t!==track) : [track]
    }
    const rows = []
    const current = ctx.quality?.profileId
    for(const p of info.profiles){
        if(!p.id || !p.width || !p.height || !p.video_kbps) continue
        if(ctx.menu==='tracks' && p.id!==current) continue
        if(ctx.menu==='quality' && p.id===current) continue
        for(const a of choices){
            const quality = {mode:'fixed',profileId:p.id,range:'SDR',bitrate:p.video_kbps,
                resolution:/^avc-\d+-/.test(p.id) ? p.id.split('-')[1]+'p' : p.width+'×'+p.height,
                width:p.width,height:p.height,codec:p.codec==='avc'?'H.264':'HEVC'}
            const title = normalize(a?.Title)
            const named = title && audioTracks.filter(t=>normalize(t.Title)===title).length===1
            const choice = {mediaId:ctx.mediaId,mediaType:ctx.mediaType,catalog:ctx.catalog,
                season:ctx.season,episode:ctx.episode,sourceKey:ctx.sourceKey,hash:ctx.hash,fileId,
                kind:'profile',verified:true,quality,id:p.id,voice:named ? a.Title : '',audio:a?.Index ?? 0,
                sourceName:!named && a ? '#' + (a.Index+1) + (a.Language ? ' · '+a.Language : '') : ''}
            choice.resolve = async()=>profileTarget({...ctx,fileId},choice,base,probe.DurationNS/1e9)
            rows.push(choice)
        }
    }
    return rows
}
