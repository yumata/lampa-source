import {test,expect,vi} from 'vitest'
import {addSource, hasSources, collectSources} from '../src/core/timetable_sources'

test('broken, disabled and late sources cannot block or replace a working source', ()=>{
    const emit = vi.fn()
    let late, hidden
    const fail = addSource('broken',()=>{ throw Error('offline') })
    const good = addSource('good',({from},send)=>send([{card:{id:1},episode:{air_date:from}}]))
    const slow = addSource('late',(_,send)=>{late=send})
    const hide = addSource('removed',(_,send)=>{hidden=send})
    const cancel = collectSources({from:'2027-01-01',to:'2027-01-30'},emit)
    hide()
    hidden([{card:{id:2}}])
    cancel()
    late([{card:{id:3}}])
    expect(emit).toHaveBeenCalledTimes(1)
    expect(emit.mock.calls[0][0].card.id).toBe(1)
    fail()
    good()
    slow()
    expect(hasSources()).toBe(false)
})

test('a replacement survives cleanup of an older registration', ()=>{
    const a = addSource('test',()=>{})
    const b = addSource('test',()=>{})
    a()
    expect(hasSources()).toBe(true)
    b()
    expect(hasSources()).toBe(false)
})

import {episodeKey} from '../src/core/timetable_sources'

test('episode identity ignores conflicting air dates and distinguishes episodes on one day', ()=>{
    const card = {id:22,source:'tmdb',name:'Lake'}
    const episode = {season_number:1,episode_number:2,air_date:'2027-01-02'}
    const key = episodeKey({card,episode})
    expect(key).toBe('22:1:2')
    expect(episodeKey({card,episode:{...episode,air_date:'2027-01-03'}})).toBe(key)
    expect(episodeKey({card,episode:{...episode,episode_number:3}})).not.toBe(key)
    expect(episodeKey({card,episode:{...episode,episode_number:'<img>'}})).toBeUndefined()
})
