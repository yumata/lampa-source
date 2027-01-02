import {beforeEach, describe, expect, test, vi} from 'vitest'

vi.mock('../plugins/shots/utils/api.js', () => ({default: {lenta: vi.fn()}}))

import Api from '../plugins/shots/utils/api.js'
import Roll from '../plugins/shots/utils/roll.js'

let requests = []
let base     = {}

function range(from, to){
    let items = []

    for(let id = from; id >= to; id--) items.push({id})

    return items
}

function ids(items){
    return items.map(a=>a.id)
}

function sorted(list){
    return list.slice().sort((a,b)=>b - a)
}

beforeEach(() => {
    requests = []
    base     = {new: range(200, 191), popular: range(190, 181), old: range(200, 101)}

    global.Lampa = {
        Status: function(need){
            this.data   = {}
            this.append = (name, data)=>{
                this.data[name] = data

                if(Object.keys(this.data).length == need) this.onComplite()
            }
        },
        Storage: {cache: ()=>[]},
        // Предсказуемая замена перемешиванию: разворот на месте
        Arrays: {shuffle: (array)=>array.reverse()}
    }

    Api.lenta.mockImplementation((query, call)=>{
        requests.push(query)

        if(query.sort != 'from_id') return call(base[query.sort])
        if(query.with_viewed)       return call([])

        call(base.old.filter(a=>!query.id || a.id < query.id).slice(0, 50))
    })
})

describe('Лента Shots: перемешивание', () => {
    test('старые перемешаны и идут после новых и популярных', () => {
        let items

        Roll.start((a)=>items = ids(a))

        expect(sorted(items.slice(0, 20))).toEqual(ids(range(200, 181)))
        expect(items.slice(20)).toEqual(ids(range(180, 151)).reverse())
    })

    test('следующая порция перемешана, курсор не сбивается', () => {
        let items

        Roll.start(()=>{})
        Roll.next((a)=>items = ids(a))

        expect(requests[requests.length - 1].id).toBe(151)
        expect(items).toEqual(ids(range(150, 101)).reverse())

        Roll.next((a)=>items = a)

        expect(items).toEqual([])
    })

    test('нет новых, популярных и старых: пустой список', () => {
        let items

        base = {new: [], popular: [], old: []}

        Roll.start((a)=>items = a)

        expect(items).toEqual([])
    })
})
