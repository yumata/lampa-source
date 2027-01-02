// Provider data stays separate from native HLS levels and browser AudioTrack objects.
export function normalize(value){
    const key = String(value || '').trim().toLowerCase().replace(/\s+/g,' ')
    return /^(unknown|неизвестно|und)$/.test(key) ? '' : key
}

function sameMedia(a,b){
    if(!a.mediaId || !a.catalog || !b || a.mediaType !== b.mediaType ||
        a.catalog !== b.catalog || String(a.mediaId) !== String(b.mediaId)) return false
    if(a.edition && b.edition && normalize(a.edition) !== normalize(b.edition)) return false
    if(a.mediaType === 'movie') return true
    return a.mediaType === 'tv' && a.season > 0 && a.episode > 0 &&
        a.season === b.season && a.episode === b.episode
}

function sameQuality(a={}, b={}){
    return !!a.range && !!a.resolution && !!a.mode && a.mode === b.mode &&
        a.range === b.range && a.resolution === b.resolution && (a.profileId||'') === (b.profileId||'')
}

export function evaluate(context, choice, menu){
    if(!sameMedia(context, choice)) return 'reject'
    if(choice.unconfirmed || leavesProfile(context,choice)) return 'confirm'
    const voice = normalize(context.voice)
    const matches = menu === 'tracks' ? sameQuality(context.quality, choice.quality) :
        voice && voice === normalize(choice.voice)
    return matches ? 'allow' : 'confirm'
}

export function leavesProfile(context,choice){
    return context.menu !== 'next' && !!context.quality?.profileId &&
        (choice.kind !== 'profile' || context.sourceKey !== choice.sourceKey)
}

export function validTarget(context, requested, target){
    const v = target && target.choice
    if(!v || !v.verified || !sameMedia(context,v) || v.sourceKey !== requested.sourceKey) return false
    const before = requested.quality || {}
    const after = v.quality || {}
    return (!normalize(requested.voice) || normalize(v.voice) === normalize(requested.voice)) &&
        ['range','resolution','mode','profileId'].every(k=>!before[k] || before[k] === after[k]) &&
        ['fileId','hash','edition'].every(k=>!requested[k] || requested[k] === v[k])
}

export function uniqueChoices(rows){
    const seen = new Set()
    return rows.filter(r=>{
        if(!r || !r.id || !r.sourceKey || typeof r.resolve !== 'function') return false
        const key = JSON.stringify([r.kind,r.sourceKey,r.fileId,r.id,r.audio,normalize(r.voice),r.quality?.profileId])
        if(seen.has(key)) return false
        seen.add(key)
        return true
    })
}

export function nextChoice(ctx, rows){
    const matches = rows.filter(r=>r.verified && evaluate(ctx,r,'tracks') === 'allow' &&
        evaluate(ctx,r,'quality') === 'allow')
    return matches.find(r=>r.sourceKey === ctx.sourceKey) || matches[0]
}

export async function collect(providers, context, signal, update){
    let rows = [], failed = 0
    function append(found){
        if(signal.aborted) return
        const valid = uniqueChoices(found).filter(choice=>sameMedia(context,choice))
        if(!valid.length) return
        const merged = uniqueChoices(rows.concat(valid))
        if(merged.length === rows.length) return
        rows = merged
        if(update) update(rows)
    }
    await Promise.all(providers.map(async list=>{
        if(signal.aborted) return
        try {
            append(await list(context,signal,append))
        } catch(e) {
            if(!signal.aborted) failed++
        }
    }))
    return {rows:signal.aborted ? [] : rows, failed}
}
