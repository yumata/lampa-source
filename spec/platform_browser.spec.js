import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {describe, expect, test} from 'vitest'

function load(path, globals){
    let source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
        .replace(/^import .*$/gm, '').replace('export default ', 'globalThis.module = ')
    let context = vm.createContext(globals)
    vm.runInContext(source, context)
    return context.module
}

function detect(userAgent, touch = false){
    const values = {}
    const Platform = load('core/platform.js', {
        navigator: {userAgent},
        window: {},
        Storage: {
            set(key, value){ values[key] = value },
            get(key){ return values[key] },
            field(){ return 'controll' }
        },
        Arrays: {isArray: Array.isArray},
        Utils: {isTouchDevice: ()=>touch},
        $: ()=>({addClass(){}, toggleClass(){}})
    })
    Platform.init()
    return Platform
}

describe('Linux browser input', ()=>{
    test.each([
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0'
    ])('accepts a click without recent mouse movement on %s', userAgent=>{
        const Platform = detect(userAgent)
        const input = load('interaction/device_input.js', {Platform})
        expect(input.canClick()).toBe(true)
        expect(Platform.get()).toBe('browser')
    })

    test.each([
        ['Mozilla/5.0 (SMART-TV; Linux; Tizen 10.0)', ''],
        ['Mozilla/5.0 (X11; Linux armv7l) Tizen 10.0', ''],
        ['Mozilla/5.0 (X11; Linux armv7l) Web0S', ''],
        ['Mozilla/5.0 (X11; Linux armv7l) VIDAA', ''],
        ['Mozilla/5.0 (X11; Linux armv7l) HbbTV/1.2.1', ''],
        ['Mozilla/5.0 (X11; Linux x86_64) Android TV', ''],
        ['Mozilla/5.0 (Linux; Android 14)', ''],
        ['Mozilla/5.0 (X11; Linux x86_64) Electron/30.0', 'electron']
    ])('preserves the platform for %s', (agent, expected)=>{
        expect(detect(agent).get()).toBe(expected)
    })

    test('keeps touch navigation on Linux touchscreens', ()=>{
        expect(detect('Mozilla/5.0 (X11; Linux x86_64)', true).get()).toBe('')
    })
})
