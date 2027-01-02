import { describe, it, expect, vi } from 'vitest'

const calls = []

vi.mock('../../../utils/utils', ()=>({default: {checkEmptyUrl: url=>'https://' + url}}))
vi.mock('../../../utils/reguest', ()=>({default: function(){
    this.timeout = ()=>{}
    this.clear   = ()=>{}
    this.native  = (url, done, fail, post)=>calls.push({url, done, post})
}}))

import Scrape from './scrape'

const HASH = 'a'.repeat(40)

describe('scrape', ()=>{
    it('sends only jac.red BTIH magnets and keeps parser numbers beside the live ones', ()=>{
        vi.useFakeTimers()

        let items = [
            {jacred: true, MagnetUri: 'magnet:?xt=urn:btih:' + HASH + '&tr=udp://t:1', Seeders: 444, Peers: 5},
            {jacred: true, MagnetUri: 'https://example.org/file.torrent', Seeders: 3, Peers: 1},
            {jacred: true, MagnetUri: 'magnet:?xt=urn:btih:' + 'B'.repeat(32), Seeders: 7, Peers: 2},
            {jacred: true, MagnetUri: 'magnet:?xt=urn:btih:short', Seeders: 1, Peers: 1},
            {jacred: false, MagnetUri: 'magnet:?xt=urn:btih:' + 'c'.repeat(40), Seeders: 1, Peers: 1}
        ]
        let updates = 0

        Scrape.check(items, ()=>updates++)

        expect(JSON.parse(calls[0].post).magnets).toEqual([items[0].MagnetUri, items[2].MagnetUri])

        calls[0].done({status: 'running', operation_id: 'x', version: 1, order: [HASH, 'bb'], results: {
            [HASH]: {pending: true, seeders: 1, leechers: 0}
        }})

        expect(items[0].LiveSeeds).toBe(undefined)

        vi.advanceTimersByTime(1000)

        expect(calls[1].url).toMatch(/\/api\/search\/scrape\/x\?since=1$/)

        let reply = {status: 'completed', version: 2, results: {
            [HASH]: {pending: false, seeders: 12, leechers: 4},
            bb: {pending: false, seeders: 0, leechers: 0, dht_seeds: 900}
        }}

        calls[1].done(reply)

        expect([items[0].Seeders, items[0].Peers, items[0].LiveSeeds, items[0].LivePeers]).toEqual([444, 5, 12, 4])
        expect([items[2].Seeders, items[2].LiveSeeds, items[2].LiveDht]).toEqual([7, undefined, true])
        expect(updates).toBe(1)

        // тот же ответ второй раз ничего не меняет
        calls[1].done(reply)

        expect(updates).toBe(1)

        vi.useRealTimers()
    })
})
