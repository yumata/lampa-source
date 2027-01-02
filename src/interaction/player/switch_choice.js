import {evaluate, validTarget, normalize} from './choices'

export function matchSubtitle(previous, tracks){
    if(!previous || !normalize(previous.label)) return
    const equal = tracks.filter(track=>normalize(track.label) === normalize(previous.label) &&
        normalize(track.lang || track.language) === normalize(previous.lang || previous.language))
    if(equal.length === 1) return equal[0]
}

// Lookup and confirmation are reversible. Don't release a scarce encoder slot
// until both have succeeded and the previous state has been captured.
export async function switchChoice(context, choice, signal, ops){
    const current = ()=>!signal.aborted && ops.current()
    let target, snapshot, applied = false
    async function discard(){
        if(target?.release) await target.release()
    }
    try{
        if(!current()) return 'cancelled'
        target = await choice.resolve(signal)
        if(!current()) return 'cancelled'
        if(!validTarget(context, choice, target)) return 'failed'
        if(evaluate(context,target.choice,context.menu) === 'confirm'){
            if(!await ops.confirm(target.choice) || !current()) return 'cancelled'
        }
        const live = ops.capture()
        if(target.duration > 0 && live.position >= target.duration){
            ops.onError?.({code:'shorter'})
            return 'failed'
        }
        if(!current()) return 'cancelled'
        snapshot = live
        if(ops.beforeOpen) await ops.beforeOpen(target)
        if(!current()) return 'cancelled'
        const data = target.open ? await target.open(signal) : target.playData
        if(!current()) return 'cancelled'
        if(!data || !data.url) throw Error('Missing media URL')
        await ops.apply(data,snapshot,target.choice)
        if(!current()) return 'cancelled'
        ops.commit(target)
        applied = true
        return 'applied'
    }
    catch(e){
        const failed = target
        target = null
        try{ await failed?.release?.() }catch(err){ ops.onError?.(err) }
        if(!current()) return 'cancelled'
        ops.onError?.(e)
        if(snapshot){
            try{
                await ops.restore(snapshot)
                return current() ? 'restored' : 'cancelled'
            }
            catch(error){ ops.onError?.(error) }
        }
        return 'failed'
    }
    finally{
        if(!applied){
            try{ await discard() }catch(err){ ops.onError?.(err) }
        }
    }
}
