import {test, expect, vi} from 'vitest'
import {premieres, loadMovies} from '../src/core/timetable_movies'

const country = (iso_3166_1, ...dates)=>({iso_3166_1, release_dates: dates.map(([type,day])=>({type, release_date:day+'T00:00:00Z'}))})

test('first worldwide dates, excluding festivals, discs, TV and malformed entries', ()=>{
    expect(premieres([
        country('US',[1,'2027-01-01'],[3,'2027-02-02'],[4,'2027-01-05'],[5,'2027-01-02']),
        country('FR',[2,'2027-01-05'],[4,'2027-01-05'],[6,'2027-01-01'],[3,'2026-02-30']),
        country('US',[4,'2027-01-05'])
    ])).toEqual([{date:'2027-01-05',cinema:['FR'],digital:['FR','US']}])
    expect(premieres([])).toEqual([])
})

test('bounded requests, failures, cancellation and cache expiry', ()=>{
    const cards = [1,2,3,4,5].map(id=>({id,source:'tmdb',original_title:'Test'}))
    const pending = [], emit = vi.fn(), fetch = (id,done)=>pending.push(done)
    const cancel = loadMovies([...cards,cards[0],{id:6,original_name:'TV',source:'tmdb'}],fetch,emit)
    expect(pending.length).toBe(3)
    pending[0](null)
    pending[1]([country('US',[3,'2027-01-01'],[4,'2027-01-15'])])
    expect(pending.length).toBe(5)
    expect(emit).toHaveBeenCalledTimes(1)
    cancel()
    pending[2]([country('GB',[4,'2027-02-01'])])
    expect(emit).toHaveBeenCalledTimes(1)
    loadMovies([cards[1]],fetch,emit)
    expect(pending.length).toBe(5)
    vi.useFakeTimers()
    try {
        vi.setSystemTime(Date.now()+86400001)
        loadMovies([cards[1]],fetch,emit)
        expect(pending.length).toBe(6)
        pending[5]([country('US',[3,'2027-01-03'])])
        expect(emit.mock.calls.at(-1)[1][0].date).toBe('2027-01-03')
    } finally { vi.useRealTimers() }
})
