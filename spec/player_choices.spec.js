import {expect, test} from 'vitest'
import {evaluate, uniqueChoices, nextChoice, collect, normalize, validTarget} from '../src/interaction/player/choices'

const ctx = {catalog:'tmdb', mediaId:'42', mediaType:'tv', season:1, episode:3,
    sourceKey:'first', voice:'Studio A', quality:{mode:'fixed',resolution:'1080p',range:'SDR'}}
const row = {...ctx, id:'main',kind:'online',verified:true,resolve:()=>{}}
test('sameResolution: distinct streams survive, exact duplicate is removed',()=>{
    const rows = [row,{...row},{...row,sourceKey:'second'},
        {...row,kind:'profile',quality:{...ctx.quality,profileId:'avc-1080-v1'}}]
    expect(uniqueChoices(rows)).toHaveLength(3)
})
test('conflictingMedia: ambiguous episodes, another edition or catalog cannot be selected',()=>{
    for(const other of [{catalog:'imdb'},{mediaType:'movie'},{episode:0},{episode:4},{mediaId:'43'},{edition:'extended'}]){
        expect(evaluate({...ctx,edition:'theatrical'},{...row,...other},'quality')).toBe('reject')
    }
})
test('secondaryChange: compare voice for quality, display mode and range for tracks',()=>{
    expect(evaluate(ctx,{...row,voice:'  studio   a '},'quality')).toBe('allow')
    for(const voice of ['B','',undefined,'Неизвестно'])expect(evaluate(ctx,{...row,voice},'quality')).toBe('confirm')
    expect(evaluate(ctx,{...row,quality:{...ctx.quality,bitrate:200}},'tracks')).toBe('allow')
    for(const change of [{mode:'auto'},{range:'HDR'},{range:''},{resolution:'720p'},{profileId:'low'}])
        expect(evaluate(ctx,{...row,quality:{...ctx.quality,...change}},'tracks')).toBe('confirm')
    expect(normalize('  Studio   A ')).toBe('studio a')
})
test('missingVoice: a selected track and episode must survive verification',()=>{
    expect(validTarget(ctx,row,{choice:{...row,voice:'B'}})).toBe(false)
    expect(validTarget(ctx,row,{choice:{...row,episode:5}})).toBe(false)
    expect(validTarget(ctx,row,{choice:{...row,verified:false}})).toBe(false)
    expect(validTarget(ctx,row,{choice:row})).toBe(true)
})
test('an unknown preliminary mode may resolve to auto, a fixed promise cannot',()=>{
    const target={choice:{...row,quality:{mode:'auto'}}}
    expect(validTarget(ctx,{...row,quality:{mode:''}},target)).toBe(true)
    expect(validTarget(ctx,row,target)).toBe(false)
})
test('leaving the current profile requires confirmation even for the same voice',()=>{
    const active={...ctx,quality:{...ctx.quality,profileId:'avc-1080-v1'}}
    expect(evaluate(active,{...row,kind:'local'},'quality')).toBe('confirm')
    expect(evaluate(active,{...row,sourceKey:'another'},'quality')).toBe('confirm')
    expect(evaluate(active,{...row,kind:'profile'},'quality')).toBe('allow')
})
test('nextEpisode: only exact, verified matches are eligible, original provider preferred',()=>{
    const other = {...row,sourceKey:'alternative'}
    expect(nextChoice(ctx,[other,row])).toBe(row)
    expect(nextChoice(ctx,[{...row,voice:'B'},other])).toBe(other)
    expect(nextChoice(ctx,[{...other,verified:false},{...row,episode:7}])).toBeUndefined()
})
test('partial lookup survives a failed provider and ignores stale results',async()=>{
    const calls=[]
    const source=new AbortController()
    const results=await collect([()=>[row],()=>{throw Error('unavailable')}],ctx,source.signal,r=>calls.push(r))
    expect(results.rows).toEqual([row])
    expect(results.failed).toBe(1)
    expect(calls[0]).toEqual([row])
    const stale=collect([async()=>[row]],ctx,source.signal,r=>calls.push(r))
    source.abort()
    expect((await stale).rows).toEqual([])
    expect(calls).toHaveLength(1)
})

test('a title-only season pack always requires explicit confirmation',()=>{
    const candidate={...row,kind:'torrent',unconfirmed:true}
    expect(evaluate(ctx,candidate,'quality')).toBe('confirm')
    expect(evaluate(ctx,candidate,'tracks')).toBe('confirm')
    expect(nextChoice(ctx,[candidate])).toBeUndefined()
})

test('a provider publishes its first result before a slow neighbour, once only',async()=>{
    const calls=[]
    let finish
    const pending=collect([async(c,s,emit)=>{
        emit([row])
        await new Promise(resolve=>{finish=resolve})
        return [row]
    }],ctx,new AbortController().signal,rows=>calls.push(rows))
    expect(calls).toEqual([[row]])
    finish()
    expect((await pending).rows).toEqual([row])
    expect(calls).toHaveLength(1)
})
