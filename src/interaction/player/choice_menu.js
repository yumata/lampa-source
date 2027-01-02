import Select from '../select'
import Controller from '../../core/controller'
import Lang from '../../core/lang'
import Permit from '../../core/account/permit'
import Noty from '../noty'
import Utils from '../../utils/utils'
import {collect, evaluate, leavesProfile, validTarget} from './choices'
import {prepareNext, sessionMatches, nextItem} from './choice_session'
import {switchChoice} from './switch_choice'

const providers = new Map()
const tr = key=>Lang.translate('player_choice_' + key)
const text = value=>$('<span>').text(String(value || '')).html()
const join = parts=>parts.filter(Boolean).join(' · ')
let generation = 0
let request, preference, activeTarget, busy = false
let userIdentity, userGeneration = 0

function userKey(){
    const account = Permit.account
    const identity = JSON.stringify([account.id || account.email,Permit.profile.id])
    if(identity !== userIdentity){
        userIdentity = identity
        userGeneration++
    }
    return String(userGeneration)
}

function addChoiceProvider(id, list, supports){
    if(!id || typeof list !== 'function') return
    providers.set(id,{list,supports})
    return ()=>{ if(providers.get(id)?.list === list) providers.delete(id) }
}

function context(data, menu, video){
    const card = data.card || {}
    const source = data.choiceSource || {}
    const hash = source.hash || data.torrent_hash
    const resolution = video?.videoWidth ? Utils.resolutionToQuality(video.videoWidth,video.videoHeight,'p') : ''
    const quality = Object.assign({mode:'fixed',range:'',resolution}, source.quality)
    const id = card.id
    const mediaType = card.media_type || (card.name ? 'tv' : 'movie')
    return Object.freeze({card,menu,mediaType,mediaId:id ? String(id) : '',catalog:card.source || 'tmdb',
        season:Number(data.season)||0,episode:Number(data.episode)||0, edition:source.edition,
        sourceKey:source.sourceKey || hash || '', voice:source.voice || data.voice_name || '',
        hash,fileId:source.fileId || data.id,audio:source.audio ?? null,quality,
        url:data.url,originalUrl:source.url || data.url_orig || data.url,
        original:source.original || Object.assign({},data),
        position:video?.currentTime || 0,paused:!!video?.paused,generation,userKey:userKey()})
}

function available(ctx){
    if(!ctx.mediaId || (ctx.mediaType === 'tv' && !(ctx.season && ctx.episode)) ||
        typeof AbortController === 'undefined' || typeof Promise === 'undefined') return []
    return Array.from(providers.values()).filter(p=>!p.supports || p.supports(ctx)).map(p=>p.list)
}

function cancel(){
    generation++
    request?.abort()
    request = null
}

function stop(exit){
    cancel()
    busy = false
    if(exit) preference = null
    const old = activeTarget
    activeTarget = null
    if(old?.release) Promise.resolve().then(()=>old.release()).catch(()=>Noty.show(tr('error')))
}

function describe(row){
    const q = row.quality || {}
    const video = join([q.mode === 'auto' ? 'Auto' : q.resolution || Lang.translate('player_unknown'), q.range])
    return join([video, row.voice || Lang.translate('player_unknown')])
}

function confirm(ctx,row,signal){
    return new Promise(resolve=>{
        const finish = answer=>{
            signal.removeEventListener('abort', abort)
            resolve(answer)
        }
        const abort = ()=>finish(false)
        signal.addEventListener('abort',abort,{once:true})
        Select.show({
            title:tr(row.unconfirmed ? 'unconfirmed_change' : leavesProfile(ctx,row) ? 'profile_change' : ctx.menu === 'tracks' ? 'video_change' : 'audio_change'),
            items:[
                {title:Lang.translate('cancel'),subtitle:text(describe(ctx)), selected:true},
                {title:tr('switch'),subtitle:text(join([describe(row),row.sourceName,tr('position')+' '+Utils.secondsToTime(ctx.position)])),accept:true}
            ],
            onBack:()=>finish(false),
            onSelect:item=>finish(!!item.accept)
        })
    })
}

function remember(ctx, choice){
    preference = {userKey:ctx.userKey,mediaType:ctx.mediaType,mediaId:ctx.mediaId,catalog:ctx.catalog,
        sourceKey:choice.sourceKey,voice:choice.voice,quality:choice.quality}
}

async function reopenProfile(target,snapshot,player,signal,valid){
    try{
        const data = await target.open(signal)
        if(valid()) await player.load({...snapshot.data,...data},snapshot,null,signal)
        if(!valid()) return target.release?.()
        activeTarget = target
    }catch(error){
        await target.release?.()
        throw error
    }
}

function recover(snapshot,player,signal,valid,end,retry){
    const original = snapshot.data.choiceSource?.original
    const items = [{title:Lang.translate('cancel'),selected:true,onSelect:end}]
    if(original) items.push({title:tr('original'),onSelect:async()=>{
        if(!valid()) return
        try{
            await player.load(original,snapshot,null,signal)
            if(valid()){
                preference = null
                end()
            }
        }catch(e){
            if(valid()) recover(snapshot,player,signal,valid,end,retry)
        }
    }})
    items.push({title:tr('retry'),onSelect:retry})
    Select.show({title:tr('restore_error'),items,onBack:end})
}

// Resolve a new episode against its own metadata before the old player is
// torn down. The playlist, history and callback stay under Player's control.
function advance(item, player, launch){
    if(!preference) return false
    const old = player.data()
    const next = {...item,card:item.card || old.card}
    const ctx = context(next,'next')
    if(!sessionMatches(preference,ctx)){
        preference = null
        return false
    }
    if(busy) return true
    cancel()
    request = new AbortController()
    const signal = request.signal
    const valid = ()=>!signal.aborted && player.data() === old && ctx.userKey === userKey()
    const saved = preference
    const controller = Controller.enabled().name
    const sources = available(ctx)
    busy = true
    function end(){
        if(!valid()) return
        busy = false
        cancel()
        Controller.toggle(controller)
    }
    const timeout = setTimeout(()=>{
        if(valid()){
            end()
            Noty.show(tr('error'))
        }
    },30000)
    signal.addEventListener('abort',()=>clearTimeout(timeout),{once:true})
    async function start(target,snapshot){
        if(!valid()) return target?.release?.()
        clearTimeout(timeout)
        let previous
        try{
            let data = target.playData
            if(target.open){
                if(activeTarget?.release && activeTarget.open){
                    const active = activeTarget
                    const captured = player.capture()
                    await active.release()
                    if(!valid()) return
                    previous = active
                    snapshot = captured
                    activeTarget = null
                }
                if(!valid()) return
                data = await target.open(signal)
            }
            if(!valid()) return target.release?.()
            if(!data?.url) throw new Error('Missing media URL')
            const ready = nextItem(next,data)
            ready.choiceSource = {...ready.choiceSource,sourceKey:target.choice.sourceKey,
                voice:target.choice.voice,quality:target.choice.quality}
            remember(ctx,target.choice)
            launch(ready)
            activeTarget = target
        }catch(error){
            try{ await target.release?.() }catch(e){ Noty.show(tr('error')) }
            if(!valid()) return
            if(!snapshot) return fail()
            if(previous){
                try{
                    await reopenProfile(previous,snapshot,player,signal,valid)
                    if(valid()){
                        end()
                        Noty.show(tr('restored'))
                    }
                    return
                }catch(e){
                    if(!valid()) return
                }
            }
            recover(snapshot,player,signal,valid,end,()=>start(target,snapshot))
        }
    }
    function fail(){
        if(valid()){
            end()
            Noty.show(tr('error'))
        }
    }
    collect(sources,ctx,signal).then(async({rows})=>{
        if(!valid()) return
        const found = await prepareNext(saved,ctx,next,rows,signal)
        if(found.status === 'exact') return start(found.target)
        if(!valid()) return
        clearTimeout(timeout)
        const items = [{title:Lang.translate('cancel'),selected:true,onSelect:end},
            {title:tr('original'),onSelect:()=>{
                if(!valid()) return
                preference = null
                end()
                launch(item)
            }}]
        rows.forEach(row=>items.push({title:text(describe(row)),subtitle:text(row.sourceName),onSelect:()=>{
            if(!valid()) return
            Promise.resolve().then(()=>row.resolve(signal)).then(async target=>{
                if(!validTarget(ctx,row,target)){
                    await target?.release?.()
                    return fail()
                }
                return start(target)
            }).catch(fail)
        }}))
        Select.show({title:tr('next'),items,onBack:end})
    }).catch(fail)
    return true
}

function present(menu, options, data, player){
    if(busy) return false
    cancel()
    const ctx = context(data,menu,player.video())
    const lists = available(ctx)
    if(!lists.length) return false
    request = new AbortController()
    const signal = request.signal
    const current = ()=>!signal.aborted && player.data() === data && ctx.userKey === userKey()
    const local = options.items.slice()
    const originalBack = options.onBack
    const cache = new Map()
    let timer
    function dismiss(){
        clearTimeout(timer)
        if(current()) cancel()
        originalBack?.()
    }
    function status(name){return {title:name,ghost:true,noenter:true}}
    function rowFor(choice){
        if(cache.has(choice)) return cache.get(choice)
        const q = choice.quality || {}
        const deferred = choice.kind === 'online' && !q.resolution && !q.mode && choice.sourceName
        const title = deferred ? join([choice.sourceName,choice.voice]) : menu === 'tracks' ? join([choice.voice || Lang.translate('player_unknown'),q.resolution,q.range]) : describe(choice)
        const unknownCut = ctx.mediaType === 'movie' && ['online','torrent'].includes(choice.kind) &&
            (!ctx.edition || !choice.edition)
        const subtitle = join([choice.kind === 'local' ? tr('original') : deferred ? tr('on_select') : choice.sourceName, unknownCut ? tr('cut') : '',
            q.codec, q.bitrate ? q.bitrate+' kbps' : '', !choice.verified && !deferred ? '?' : ''])
        const row = {title:text(title),subtitle:text(subtitle),onSelect:()=>choose(choice)}
        cache.set(choice,row)
        return row
    }
    function items(rows, pending, failed){
        const result = local.slice()
        const original = rows.filter(r=>r.kind==='local')
        result.push(...original.map(rowFor))
        const other = rows.filter(r=>r.kind==='online'||(r.kind==='torrent' && !r.unconfirmed))
        if(other.length){
            result.push({separator:true,title:tr(menu==='tracks'?'tracks':'sources')})
            other.sort((a,b)=>Number(evaluate(ctx,a,menu)!=='allow')-Number(evaluate(ctx,b,menu)!=='allow'))
            result.push(...other.map(rowFor))
        }
        const profiles = rows.filter(r=>r.kind==='profile')
        if(profiles.length) result.push({separator:true,title:tr('profile')},...profiles.map(rowFor))
        const packs = rows.filter(r=>r.kind==='torrent' && r.unconfirmed)
        if(packs.length) result.push({separator:true,title:tr('unconfirmed')},...packs.map(rowFor))
        if(!pending && menu==='quality' && !profiles.length && !original.length &&
            lists.includes(providers.get('profiles')?.list)) result.push(status(tr('no_profiles')))
        if(pending || failed || !result.length) result.push(status(pending ? Lang.translate('loading') : tr(failed?'partial':'empty')))
        return result
    }
    async function choose(choice,retrySnapshot){
        if(!current() || busy) return
        clearTimeout(timer)
        busy = true
        const previous = activeTarget
        let released = false, reason, recovery
        const outcome = await switchChoice(ctx,choice,signal,{
            current,
            confirm:row=>confirm(ctx,row,signal),
            capture:()=>retrySnapshot || player.capture(),
            beforeOpen:async target=>{
                if(previous?.release && target.open){
                    await previous.release()
                    released = true
                    if(activeTarget === previous) activeTarget = null
                }
            },
            apply:(value,snapshot,row)=>player.load(value,snapshot,row,signal),
            commit:target=>{
                if(previous?.release && !released) Promise.resolve(previous.release()).catch(()=>Noty.show(tr('error')))
                activeTarget = target
                remember(ctx,target.choice)
            },
            restore:async snapshot=>{
                recovery = snapshot
                if(released && previous.open) await reopenProfile(previous,snapshot,player,signal,current)
                else if(retrySnapshot) throw new Error('Previous stream is no longer active')
                else if(current()) await player.load(snapshot.data,snapshot,null,signal)
                recovery = null
            },
            onError:e=>{ reason=e }
        })
        if(signal.aborted) return
        busy = false
        if(!current()) return
        if(outcome === 'failed' && (recovery || retrySnapshot)){
            const snapshot = recovery || retrySnapshot
            return recover(snapshot,player,signal,current,dismiss,()=>choose(choice,snapshot))
        }
        if(outcome === 'cancelled'){
            Select.show(options,cache.get(choice))
            return
        }
        if(outcome !== 'applied'){
            const failure = reason?.code === 'shorter' ? 'shorter' : reason?.status === 503 ? 'busy' : null
            Noty.show(tr(failure || (outcome==='restored' ? 'restored' : 'error')))
        }
        dismiss()
    }
    options.onBack = dismiss
    options.items = items([],true)
    Select.show(options)
    let last = []
    const discovery = new AbortController()
    signal.addEventListener('abort',()=>discovery.abort(),{once:true})
    timer = setTimeout(()=>{
        if(current() && !busy){
            Select.refresh(options,items(last,false,true))
            discovery.abort()
        }
    },30000)
    collect(lists,ctx,discovery.signal,rows=>{
        if(!current() || busy) return
        last = rows
        Select.refresh(options,items(rows,true))
    }).then(result=>{
        clearTimeout(timer)
        if(current() && !busy && !discovery.signal.aborted) Select.refresh(options,items(result.rows,false,result.failed))
    })
    return true
}

function handler(data,player){
    if(data.iptv || data.tv || !available(context(data,'quality')).length) return null
    return (menu,options)=>present(menu,options,data,player)
}

export default {addChoiceProvider, handler, advance, cancel, stop, userKey, busy:()=>busy}
