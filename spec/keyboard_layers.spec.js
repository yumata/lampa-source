import {beforeAll, describe, expect, test} from 'vitest'

let Layers

beforeAll(async ()=>{
    globalThis.window = {location: {protocol: 'http:'}}

    Layers = (await import('../src/interaction/keyboard/layers')).default
})

function columns(row, count){
    return Layers.spans(row.split(' '), count).reduce((sum, size)=>sum + size, 0)
}

function letters(rows){
    return rows.join(' ').split(' ').filter(key=>key.length == 1).filter(key=>key.toLowerCase() !== key.toUpperCase() || /[א-ת]/.test(key)).sort()
}

describe('keyboard layers', ()=>{
    test('every row of every layer fills the 12-column grid', ()=>{
        ['clarify', 'default'].forEach(style=>{
            let layout = Layers.get(style)

            Object.keys(layout).forEach(name=>{
                expect(layout[name]).toHaveLength(5)

                layout[name].forEach(row=>expect([style, name, row, columns(row)]).toEqual([style, name, row, 12]))
            })
        })
    })

    test('search has three rows of 17 columns with digits on the right', ()=>{
        let layout = Layers.get('search')

        Object.keys(layout).forEach(name=>{
            expect(layout[name]).toHaveLength(3)
            expect(layout[name][0]).toMatch(/ 1 2 3 4 5$/)
            expect(layout[name][1]).toMatch(/ 6 7 8 9 0$/)

            layout[name].forEach(row=>expect([name, row, columns(row, 17)]).toEqual([name, row, 17]))

            // пробел — под буквами: колонки 11 и 12, сразу за ним «Стереть»
            let last  = layout[name][2].split(' ')
            let space = last.indexOf('{SPACE}')

            expect([name, space, last[space + 1], Layers.spans(last, 17)[space]]).toEqual([name, 10, '{BKSP}', 2])
        })
    })

    test('voice is in the input line, not among the keys', ()=>{
        ['search', 'clarify', 'default'].forEach(style=>expect(JSON.stringify(Layers.get(style))).not.toContain('{MIC}'))
    })

    test('digit pad rows are equal', ()=>{
        let rows = Layers.get('nums').default

        expect(columns(rows[0])).toBe(columns(rows[1]))
    })

    test.each(['search', 'clarify'])('%s: alphabetical layers have the same letters, without repeats', (style)=>{
        let sizes = {'default': 33, uk: 33, en: 26, he: 27}

        Object.keys(sizes).forEach(code=>{
            let usual = letters(Layers.get(style)[code])

            expect(usual).toHaveLength(sizes[code])
            expect(new Set(usual).size).toBe(sizes[code])
            expect(letters(Layers.get(style)[code + '-abc'])).toEqual(usual)
        })
    })

    test('no key repeats within a layer', ()=>{
        ['search', 'clarify', 'default'].forEach(style=>{
            let layout = Layers.get(style)

            Object.keys(layout).forEach(name=>{
                let keys = layout[name].join(' ').split(' ')

                expect([name, keys.filter((key, index)=>keys.indexOf(key) !== index)]).toEqual([name, []])
            })
        })
    })

    test('clarify has no shift and symbols', ()=>{
        expect(Layers.get('clarify').default.join(' ')).not.toMatch(/\{(SHIFT|SIM)\}/)
        expect(Layers.get('default').default.join(' ')).toMatch(/\{SIM\} \{SHIFT\}/)
    })

    test('layer names', ()=>{
        let layout = Layers.get('default')

        expect(Layers.parse('en-abc-shift')).toEqual({code: 'en', abc: true, shift: true})
        expect(Layers.name(layout, 'en', true, true)).toBe('en-abc-shift')
        // раскладка плагина без алфавитного слоя
        expect(Layers.name({en: []}, 'en', true)).toBe('en')
    })

    test('order key shows the order it switches to', ()=>{
        ['search', 'clarify'].forEach(style=>{
            let layout = Layers.get(style)

            expect(Layers.orderTitle(layout, 'default')).toBe('АБВ')
            expect(Layers.orderTitle(layout, 'default-abc')).toBe('ЙЦУ')
            expect(Layers.orderTitle(layout, 'en-abc')).toBe('QWE')
        })
    })

    test('upper changes letters only', ()=>{
        expect(Layers.upper(['a ё {SPACE} http:// /'])).toEqual(['A Ё {SPACE} http:// /'])
    })
})
