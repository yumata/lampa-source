import {test,expect} from 'vitest'
import {prepareNext, sessionMatches} from '../src/interaction/player/choice_session'

const pref={mediaId:'42',catalog:'tmdb',mediaType:'tv',userKey:'profile1',voice:'A',sourceKey:'online',
    quality:{mode:'fixed',range:'SDR',resolution:'1080p'}}
const episode={...pref,season:1,episode:4,position:37}
const row={...episode,kind:'online',verified:true,id:'A',resolve:async()=>({choice:row,playData:{url:'episode4',voice_name:'A'}})}
const signal=new AbortController().signal
test('nextEpisode respects episode time and does not copy link, index or callback',async()=>{
    const item={season:1,episode:4,timeline:{time:37},url:'original',torrent_hash:'previous',viewed:()=>{}}
    const result=await prepareNext(pref,episode,item,[row],signal)
    expect(result.status).toBe('exact')
    expect(result.item.timeline.time).toBe(37)
    expect(result.item.episode).toBe(4)
    expect(result.item.url).toBe('episode4')
    expect(result.item.voice_name).toBe('A')
    expect(result.item.viewed).toBeUndefined()
    expect(result.item.torrent_hash).toBeUndefined()
    expect(item.url).toBe('original')
})
test('cancelNext on a missing pair, unconfirmed quality or different profile',async()=>{
    const writes=[]
    const item={viewed:()=>writes.push(true)}
    for(const r of [{...row,voice:'B'},{...row,quality:{...row.quality,range:''}},{...row,episode:5}]){
        expect((await prepareNext(pref,episode,item,[r],signal)).status).toBe('ask')
    }
    expect(writes).toHaveLength(0)
    expect(sessionMatches(pref,{...episode,userKey:'other'})).toBe(false)
    expect(sessionMatches(pref,{...episode,mediaId:'5'})).toBe(false)
    expect(sessionMatches(null,episode)).toBe(false)
})
test('lateCallback releases stale target',async()=>{
    const ac=new AbortController()
    const releases=[]
    const pending={...row, resolve:async()=>{
        ac.abort()
        return {choice:row,playData:{url:'other'},release:()=>releases.push(1)}
    }}
    expect((await prepareNext(pref,episode,{},[pending],ac.signal)).status).toBe('cancelled')
    expect(releases).toEqual([1])
})
test('preliminary match must be verified before reuse',async()=>{
    const preliminary={...row,verified:false,resolve:async()=>({choice:{...row,voice:'B'}})}
    expect((await prepareNext(pref,episode,{},[preliminary],signal)).status).toBe('ask')
})

test('next may verify a saved torrent but never adds a new one',async()=>{
    const saved={...row,kind:'torrent',verified:false,saved:true,resolve:async()=>({
        choice:{...row,kind:'torrent'},playData:{url:'next'}})}
    expect((await prepareNext(pref,episode,{},[saved],signal)).status).toBe('exact')
    expect((await prepareNext(pref,episode,{},[{...saved,saved:false}],signal)).status).toBe('ask')
})
