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
    it('sends only jac.red BTIH magnets and replaces numbers only with non-zero ones', ()=>{
        vi.useFakeTimers()

        let items = [
            {jacred: true, MagnetUri: 'magnet:?xt=urn:btih:' + HASH + '&tr=udp://t:1', Seeders: 444, Peers: 5},
            {jacred: true, MagnetUri: 'https://example.org/file.torrent', Seeders: 3, Peers: 1},
            {jacred: true, MagnetUri: 'magnet:?xt=urn:btih:' + 'B'.repeat(32), Seeders: 7, Peers: 2},
            {jacred: true, MagnetUri: 'magnet:?xt=urn:btih:short', Seeders: 1, Peers: 1},
            {jacred: false, MagnetUri: 'magnet:?xt=urn:btih:' + 'c'.repeat(40), Seeders: 1, Peers: 1},
            {jacred: true, Tracker: 'kinozal, rutracker', MagnetUri: 'magnet:?xt=urn:btih:' + 'd'.repeat(40), Seeders: 1, Peers: 1}
        ]
        let updates = 0

        Scrape.check(items, ()=>updates++)

        expect(JSON.parse(calls[0].post).magnets).toEqual([items[0].MagnetUri, items[2].MagnetUri])

        calls[0].done({status: 'running', operation_id: 'x', version: 1, order: [HASH, 'bb'], results: {
            [HASH]: {pending: true, seeders: 1, leechers: 0}
        }})

        expect(items[0].Seeders).toBe(444)

        vi.advanceTimersByTime(1000)

        expect(calls[1].url).toMatch(/\/api\/search\/scrape\/x\?since=1$/)

        calls[1].done({status: 'completed', version: 2, results: {
            [HASH]: {pending: false, seeders: 12, leechers: 4},
            bb: {pending: false, seeders: 0, leechers: 0}
        }})

        expect([items[0].Seeders, items[0].Peers]).toEqual([12, 4])
        expect(items[2].Seeders).toBe(7)
        expect(updates).toBe(1)

        vi.useRealTimers()
    })
})
