import {expect, test, vi} from 'vitest'

vi.mock('../src/core/storage/storage', ()=>({default: {}}))

import {Loudness, boostFor} from '../src/interaction/player/video/level'

function fill(list){
    let loudness = new Loudness()

    list.forEach(([db, seconds])=>{
        for(let i = 0; i < seconds / 0.4; i++) loudness.add(db, 0.4)
    })

    return loudness
}

test('тихий фильм поднимается до цели', ()=>{
    expect(boostFor(fill([[-27, 60]]))).toBeCloseTo(9, 1)
})

test('громкий фильм не трогаем', ()=>{
    expect(boostFor(fill([[-14, 60]]))).toBe(0)
})

test('подъём не больше 12 дБ', ()=>{
    expect(boostFor(fill([[-40, 60]]))).toBe(12)
})

test('мало звука — оценки нет, потом предел растёт', ()=>{
    expect(boostFor(fill([[-27, 4]]))).toBe(null)
    expect(boostFor(fill([[-40, 10]]))).toBeCloseTo(6, 0)
})

test('тишина и фон в замер не идут', ()=>{
    expect(fill([[-70, 600]]).value()).toBe(null)
    expect(fill([[-27, 60], [-45, 60]]).value()).toBeCloseTo(-27, 1)
})

test('редкие взрывы почти не сдвигают оценку речи', ()=>{
    expect(fill([[-27, 570], [-12, 30]]).value()).toBeGreaterThan(-27.5)
    expect(fill([[-27, 570], [-12, 30]]).value()).toBeLessThan(-25)
})

test('взрыв в начале фильма не отключает подъём речи', ()=>{
    expect(boostFor(fill([[-27, 30], [-5, 3], [-27, 15]]))).toBeGreaterThan(6)
})

test('после тихого вступления громкий звук снижает подъём', ()=>{
    expect(boostFor(fill([[-40, 60]]))).toBe(12)
    expect(boostFor(fill([[-40, 60], [-16, 30]]))).toBeLessThan(6)
    expect(boostFor(fill([[-40, 60], [-16, 120]]))).toBeLessThan(4.5)
})

test('долгая громкая сцена убавляет подъём, потом он возвращается', ()=>{
    expect(boostFor(fill([[-27, 600], [-12, 40]]))).toBeLessThan(2)
    expect(boostFor(fill([[-27, 600], [-12, 40], [-27, 40]]))).toBeGreaterThan(7)
})

test('старое забывается: длина истории ограничена', ()=>{
    let loudness = fill([[-14, 900], [-27, 3600]])

    expect(loudness.seconds()).toBeLessThanOrEqual(900.01)
    expect(loudness.value()).toBeLessThan(-26)
})
