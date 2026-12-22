import {beforeEach, describe, expect, test, vi} from 'vitest'

const state = vi.hoisted(() => ({storage: {}, premium: 0}))

vi.mock('../src/core/storage/storage', () => ({default: {
    get: (name, empty = '') => state.storage[name] || empty,
    field: (name) => state.storage[name] || ''
}}))
vi.mock('../src/utils/utils', () => ({default: {}}))
vi.mock('../src/utils/reguest', () => ({default: class {}}))
vi.mock('../src/utils/episodes_parser', () => ({default: {}}))
vi.mock('../src/utils/arrays', () => ({default: {}}))
vi.mock('../src/interaction/template', () => ({default: {}}))
vi.mock('../src/interaction/modal', () => ({default: {}}))
vi.mock('../src/interaction/activity/activity', () => ({default: {active: () => ({})}}))
vi.mock('../src/core/controller', () => ({default: {}}))
vi.mock('../src/core/lang', () => ({default: {}}))
vi.mock('../src/core/platform', () => ({default: {}}))
vi.mock('../src/core/manifest', () => ({default: {}}))
vi.mock('../src/core/personal', () => ({default: {confirm: () => false}}))
vi.mock('../src/core/account/account', () => ({default: {hasPremium: () => state.premium}}))
vi.mock('../src/services/metric', () => ({default: {}}))

import IMA from '../src/interaction/advert/ima'

const OTHER = 'http://192.168.1.50:7373'
const play  = (url, torrent_hash = 'abc') => ({url, torrent_hash})

beforeEach(() => {
    state.storage = {}
    state.premium = 0
    vi.stubGlobal('window', {lampa_settings: {developer: {}}})
})

describe('Реклама: другой торрент-сервер', () => {
    test('без настройки всё как раньше', () => {
        expect(IMA.canShow(play(OTHER + '/stream/abc/0'))).toBe(true)

        state.storage.torrserver_url = 'http://127.0.0.1:8090'

        expect(IMA.canShow(play('http://127.0.0.1:8090/stream/a.mkv?link=abc&index=1&play'))).toBe(false)
        expect(IMA.canShow(play(OTHER + '/stream/abc/0'))).toBe(true)
    })

    test.each([OTHER, OTHER + '/', '192.168.1.50:7373', ' HTTP://192.168.1.50:7373 '])('адрес "%s" подходит', (address) => {
        state.storage.torrent_server_other = address

        expect(IMA.canShow(play(OTHER + '/stream/abc/0'))).toBe(false)
    })

    test('работает вместе с TorrServer', () => {
        state.storage.torrserver_url = 'http://127.0.0.1:8090'
        state.storage.torrent_server_other = OTHER

        expect(IMA.canShow(play('http://127.0.0.1:8090/stream/a.mkv?link=abc&index=1&play'))).toBe(false)
        expect(IMA.canShow(play(OTHER + '/stream/abc/0'))).toBe(false)
    })

    test.each([
        'http://192.168.1.50:73731/stream/abc/0',
        'http://192.168.1.51:7373/stream/abc/0',
        'http://online.example/video.mp4?from=' + OTHER + '/',
        'http://online.example/192.168.1.50:7373/video.mp4'
    ])('чужая ссылка не подходит: %s', (url) => {
        state.storage.torrent_server_other = OTHER

        expect(IMA.canShow(play(url))).toBe(true)
    })

    test('без torrent_hash не считается торрентом', () => {
        state.storage.torrent_server_other = OTHER

        expect(IMA.canShow(play(OTHER + '/stream/abc/0', ''))).toBe(true)
    })
})
