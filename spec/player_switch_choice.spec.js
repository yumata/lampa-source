import {expect, test} from 'vitest'
import {switchChoice, matchSubtitle} from '../src/interaction/player/switch_choice'

test('subtitle identity follows the label and language, not an ordinal',()=>{
    const before = {label:'Caption',language:'en',index:0}
    const other = {label:'Commentary',language:'en',index:0}
    const after = {...before,index:1}
    expect(matchSubtitle(before,[other,after])).toBe(after)
    expect(matchSubtitle(before,[other])).toBeUndefined()
    expect(matchSubtitle(before,[after,after])).toBeUndefined()
    expect(matchSubtitle(before,[{...after,language:'ru'}])).toBeUndefined()
})

const ctx={catalog:'tmdb',mediaId:'42', mediaType:'tv',season:1,episode:2,position:1122,paused:true,
    voice:'Sample',quality:{mode:'fixed',resolution:'1080p',range:'SDR'}}
function fixture(){
    const calls=[]
    const abort=new AbortController()
    const choice={...ctx,id:'x',sourceKey:'web',verified:true,kind:'online',resolve:async()=>target}
    const target={choice,playData:{url:'https://example.org/v'},duration:1300,release:()=>calls.push('release')}
    const ops={current:()=>!abort.signal.aborted,confirm:async()=>true,capture:()=>ctx,
        apply:async(data,snapshot)=>calls.push([data.url,snapshot.position,snapshot.paused]),
        restore:async()=>calls.push('restore'),commit:()=>calls.push('commit')}
    return {calls,abort,choice,target,ops,run:()=>switchChoice(ctx,choice,abort.signal,ops)}
}
test('shorterCut: no change on a shorter version',async()=>{
    const f=fixture()
    f.target.duration=1100
    const errors=[]
    f.ops.onError=e=>errors.push(e.code)
    expect(await f.run()).toBe('failed')
    expect(errors).toEqual(['shorter'])
    expect(f.calls).toEqual(['release'])
})
test('pausedAtZero uses the live snapshot, not an earlier position',async()=>{
    const f=fixture()
    f.ops.capture=()=>({...ctx,position:0})
    expect(await f.run()).toBe('applied')
    expect(f.calls).toEqual([['https://example.org/v',0,true],'commit'])
})
test('lateCallback: closing during resolve or confirmation cannot change playback',async()=>{
    for(const when of ['resolve','confirm']){
        const f=fixture()
        f.choice.voice='Other'
        if(when==='resolve')f.choice.resolve=async()=>{f.abort.abort();return f.target}
        else f.ops.confirm=async()=>{f.abort.abort();return true}
        expect(await f.run()).toBe('cancelled')
        expect(f.calls).toEqual(['release'])
    }
})
test('do not start transcoding before confirmation',async()=>{
    const f=fixture()
    f.choice.voice='Other'
    f.target.open=async()=>{throw Error('should not open')}
    f.ops.confirm=async()=>false
    expect(await f.run()).toBe('cancelled')
    expect(f.calls).toEqual(['release'])
})
test('failed replacement releases the new session before restoring the previous one',async()=>{
    const f=fixture()
    f.ops.apply=async()=>{throw Error('load failed')}
    expect(await f.run()).toBe('restored')
    expect(f.calls).toEqual(['release','restore'])
})
test('a late load after a channel change cannot restore or commit',async()=>{
    const f=fixture()
    f.ops.apply=async()=>f.abort.abort()
    expect(await f.run()).toBe('cancelled')
    expect(f.calls).toEqual(['release'])
})
