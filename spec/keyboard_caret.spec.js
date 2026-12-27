import {describe, expect, test} from 'vitest'
import Caret from '../src/interaction/keyboard/caret'

describe('keyboard caret', ()=>{
    test('steps within the text and stops at the edges', ()=>{
        expect(Caret.step('abc', 3, -1)).toBe(2)
        expect(Caret.step('abc', 0, -1)).toBe(0)
        expect(Caret.step('abc', 2, 1)).toBe(3)
        expect(Caret.step('abc', 3, 1)).toBe(3)
        expect(Caret.step('', 0, -1)).toBe(0)
    })

    test('never stops inside an emoji', ()=>{
        expect(Caret.step('a😀b', 3, -1)).toBe(1)
        expect(Caret.step('a😀b', 1, 1)).toBe(3)
        expect(Caret.erase('a😀b', 3)).toEqual({value: 'ab', position: 1})
    })

    test('erases to the left of the caret', ()=>{
        expect(Caret.erase('192.168', 3)).toEqual({value: '19.168', position: 2})
        expect(Caret.erase('192.168', 7)).toEqual({value: '192.16', position: 6})
    })

    test('erases nothing at the start', ()=>{
        expect(Caret.erase('192', 0)).toEqual({value: '192', position: 0})
    })

    test('inserts at the caret and moves past the inserted text', ()=>{
        expect(Caret.insert('ab', 1, ' ')).toEqual({value: 'a b', position: 2})
    })
})
