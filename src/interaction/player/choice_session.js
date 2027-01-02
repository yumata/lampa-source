import {evaluate, validTarget} from './choices'

export function sessionMatches(pref, ctx){
    return !!pref && pref.mediaType === 'tv' && ctx.mediaType === 'tv' &&
        pref.userKey === ctx.userKey && pref.catalog === ctx.catalog &&
        pref.mediaId === ctx.mediaId && ctx.season > 0 && ctx.episode > 0
}

export function nextItem(item,data){
    const result = Object.assign({},data)
    for(const key of ['season','episode','title','first_title','thumbnail','timeline','air_date','img','card']){
        if(item[key] != null) result[key] = item[key]
    }
    return result
}

export async function prepareNext(pref,ctx,item,rows,signal){
    const desired = {...ctx,voice:pref.voice,quality:pref.quality}
    const match = row=>evaluate(desired,row,'quality')==='allow' && evaluate(desired,row,'tracks')==='allow'
    const eligible = rows.filter(match).sort((a,b)=>Number(b.sourceKey===pref.sourceKey)-Number(a.sourceKey===pref.sourceKey))
    for(const row of eligible){
        if(signal.aborted) return {status:'cancelled'}
        // Never add torrents on spec or guess a file index when auto-advancing.
        if(row.kind==='torrent' && !row.saved) continue
        let target
        try{
            target = await row.resolve(signal)
            if(!signal.aborted && validTarget(ctx,row,target) && match(target.choice)){
                return {status:'exact',target,item:nextItem(item,target.playData)}
            }
        }catch(e){ if(signal.aborted) return {status:'cancelled'} }
        await target?.release?.()
    }
    return {status:signal.aborted ? 'cancelled' : 'ask'}
}
