import {describe, test, expect, vi, beforeEach} from 'vitest'

const {store, permit} = vi.hoisted(()=>({store: {}, permit: {access: false, profile: {}}}))

vi.mock('../src/interaction/settings/api', ()=>({default: {}}))
vi.mock('../src/interaction/modal', ()=>({default: {}}))
vi.mock('../src/core/controller', ()=>({default: {}}))
vi.mock('../src/interaction/noty', ()=>({default: {}}))
vi.mock('../src/core/lang', ()=>({default: {translate: (key)=>key}}))
vi.mock('../src/core/account/permit', ()=>({default: permit}))
vi.mock('../src/core/storage/storage', ()=>({default: {
    get: (name, empty)=>name in store ? store[name] : (empty === 'true' ? true : JSON.parse(empty)),
    set: (name, value)=>{ store[name] = value }
}}))

import ContentRows from '../src/core/content_rows'
import Order from '../src/core/content_rows_order'

const row = (name)=>ContentRows.named(name, 'Title ' + name, ()=>{})
const names = (calls)=>calls.map(c=>c.row_name || c.label)

describe('Row order', ()=>{
    test('saved order is applied and new rows keep their default neighbour', ()=>{
        expect(Order.orderNames(['a', 'new', 'b', 'c'], ['c', 'a', 'gone', 'b'])).toEqual(['c', 'a', 'new', 'b'])
        expect(Order.orderNames(['first', 'a', 'b'], ['b', 'a'])).toEqual(['first', 'b', 'a'])
        expect(Order.orderNames(['a', 'b'], undefined)).toEqual(['a', 'b'])
    })

    test('named rows move, hidden rows are removed, unnamed rows keep their place', ()=>{
        let keyword = Object.assign(()=>{}, {label: 'keyword'})
        let calls   = [row('a'), row('b'), keyword, row('c')]

        Order.arrange(calls, {order: ['c', 'b', 'a'], hidden: ['b']})

        expect(names(calls)).toEqual(['c', 'a', 'keyword'])
    })

    test('several lines of one row move together', ()=>{
        let one = Object.assign(()=>{}, {row_name: 'multi', n: 1})
        let two = Object.assign(()=>{}, {row_name: 'multi', n: 2})
        let calls = [one, two, row('x')]

        Order.arrange(calls, {order: ['x', 'multi']})

        expect(calls.map(c=>c.n || c.row_name)).toEqual(['x', 1, 2])
    })

    test('the editor result keeps rows it did not show next to their old neighbours', ()=>{
        expect(Order.merge({order: ['up_next', 'a', 'b'], hidden: ['up_next', 'b']}, ['b', 'a'], ['a']))
            .toEqual({order: ['up_next', 'b', 'a'], hidden: ['a', 'up_next']})
    })
})

describe('ContentRows on the main screen', ()=>{
    beforeEach(()=>{
        for(let k in store) delete store[k]
        permit.access = false
        permit.profile = {}
    })

    test('extension rows are named, the main screen follows the order of the active profile', ()=>{
        let ext = {name: 'ext', title: 'Extension', screen: ['main', 'category'], index: 0, call: ()=>()=>{}}

        ContentRows.add(ext)

        store.content_rows_main_order = {
            default: {order: ['src_b', 'ext', 'src_a']},
            profile_7: {order: ['src_a', 'src_b', 'ext'], hidden: ['ext']}
        }

        let calls = [row('src_a'), row('src_b')]

        ContentRows.call('main', {}, calls)

        expect(names(calls)).toEqual(['src_b', 'ext', 'src_a'])
        expect(store.content_rows_main_known).toEqual([
            {name: 'ext', title: 'Extension'},
            {name: 'src_a', title: 'Title src_a'},
            {name: 'src_b', title: 'Title src_b'}
        ])

        permit.access = true
        permit.profile = {id: 7}

        calls = [row('src_a'), row('src_b')]

        ContentRows.call('main', {}, calls)

        expect(names(calls)).toEqual(['src_a', 'src_b'])

        calls = [row('src_a')]

        ContentRows.call('category', {}, calls)

        expect(names(calls)).toEqual(['ext', 'src_a'])

        ContentRows.remove(ext)
    })
})

describe('Rows added after the main screen was built', ()=>{
    const loaded = (name)=>({part_loaded: true, row_name: name})
    const taken  = (name)=>Object.assign(row(name), {part_taken: true})
    const data   = (name)=>({title: name, results: [{id: 1}]})
    const late   = (name, index, extra = {})=>Object.assign({name, title: 'Late ' + name, screen: ['main'], index, call: ()=>(call)=>call(data(name))}, extra)

    beforeEach(()=>{
        for(let k in store) delete store[k]
        permit.access = false
        permit.profile = {}
    })

    test('place: after the rows above it, loaded at once when the screen is already past it', ()=>{
        expect(Order.latePlace([loaded('a'), row('b'), row('c')], ['a'], ['b', 'c'])).toEqual({index: 1, now: false})
        expect(Order.latePlace([loaded('a'), loaded('b'), row('c')], ['a'], ['b', 'c'])).toEqual({index: 1, now: true})
        expect(Order.latePlace([taken('a'), taken('b'), row('c')], ['a'], ['b', 'c'])).toEqual({index: 1, now: true})
        expect(Order.latePlace([loaded('x'), row('b')], [], ['b'])).toEqual({index: 1, now: false})
        expect(Order.latePlace([loaded('b')], [], ['b'])).toEqual({index: 0, now: true})
        expect(Order.latePlace([loaded('a')], ['a'], [])).toEqual({index: 1, now: false})
    })

    test('a late row below the shown lines waits for the next parts in its place', ()=>{
        let params = {}
        let calls  = [row('a'), row('b'), row('c'), row('d')]

        ContentRows.call('main', params, calls)

        calls[0] = loaded('a')
        calls[1] = loaded('b')

        let ext = late('ext', 3)

        ContentRows.add(ext)

        expect(names(calls)).toEqual(['a', 'b', 'c', 'ext', 'd'])
        expect(store.content_rows_main_known.map(r=>r.name)).toEqual(['a', 'b', 'c', 'ext', 'd'])

        ContentRows.remove(ext)
        ContentRows.detach(params)
    })

    test('a late row between shown lines is loaded and put above the next row, in the saved order', async ()=>{
        let params = {}
        let calls  = [row('a'), row('b'), row('c')]

        store.content_rows_main_order = {default: {order: ['ext', 'b', 'a', 'c']}}

        ContentRows.call('main', params, calls)

        expect(names(calls)).toEqual(['b', 'a', 'c'])

        calls.forEach((c, i)=>calls[i] = loaded(c.row_name))

        let ext  = late('ext', 0)
        let view = vi.fn()

        // The screen is still loading: the lines wait until it is built
        ContentRows.add(ext)

        await Promise.resolve()

        ContentRows.attach(params, view)

        expect(view).toHaveBeenCalledTimes(1)
        expect(view.mock.calls[0][0].map(d=>d.row_name)).toEqual(['ext'])
        expect(view.mock.calls[0][1]).toEqual(['b', 'a', 'c'])
        expect(names(calls)).toEqual(['b', 'a', 'c'])

        let more = late('more', 2)

        ContentRows.add(more)

        expect(view).toHaveBeenCalledTimes(2)
        expect(view.mock.calls[1][1]).toEqual(['c'])

        ContentRows.remove(ext)
        ContentRows.remove(more)
        ContentRows.detach(params)
    })

    test('hidden, disabled or other-screen late rows are not added, nor after the screen is gone', ()=>{
        let params = {}
        let calls  = [row('a'), row('b')]

        store.content_rows_main_order = {default: {hidden: ['off']}}
        store.content_rows_disabled_row = false

        ContentRows.call('main', params, calls)

        let rows = [late('off', 1), Object.assign(late('disabled_row', 1)), late('cat', 1, {screen: ['category']})]

        store.content_rows_disabled_row = false

        rows.forEach(r=>ContentRows.add(r))

        expect(names(calls)).toEqual(['a', 'b'])

        ContentRows.detach(params)

        let gone = late('gone', 1)

        ContentRows.add(gone)

        expect(names(calls)).toEqual(['a', 'b'])

        rows.concat(gone).forEach(r=>ContentRows.remove(r))
    })
})
