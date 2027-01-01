import {describe, expect, test, vi} from 'vitest'

vi.mock('../src/core/storage/storage', () => ({default: {field: () => ''}}))
vi.mock('../src/core/api/api', () => ({default: {}}))
vi.mock('../src/core/lang', () => ({default: {}}))
vi.mock('../src/core/manifest', () => ({default: {}}))
vi.mock('../src/core/timer', () => ({default: {}}))

import TitleParser from '../src/components/torrents/parser'
import TorrentQuality from '../src/components/torrents/quality'

describe('Качество раздачи: наибольшее из названия, info и ffprobe', () => {
    test('info.quality 480, в ffprobe 3840x1746', () => {
        let title = 'Гарри Поттер 1 сезон (1-2 из 8) / Harry Potter (2026) WEB-DL | SDR, 10-bit'

        expect(TorrentQuality.resolution(TitleParser.general(title).resolution, 480, {width: 3840, height: 1746})).toBe('4K')
    })

    test.each([
        ['FHD', 480, {width: 3840, height: 2160}, '4K', 'ffprobe больше названия'],
        ['4K', 480, {width: 1920, height: 1080}, '4K', 'название больше'],
        [null, 1080, {width: 1440, height: 1080}, 'FHD', 'info больше ffprobe'],
        [null, '2160', null, '4K', 'info строкой, нет ffprobe'],
        ['HD', null, null, 'HD', 'только название'],
        [null, null, {width: 1920, height: 800}, 'FHD', 'только ffprobe'],
        [undefined, undefined, undefined, '', 'данных нет'],
        [null, 0, {}, '', 'пустые данные'],
    ])('%s, %s, %o → %s (%s)', (title, info, video, result) => {
        expect(TorrentQuality.resolution(title, info, video)).toBe(result)
    })

    test('из раздачи берётся первая видеодорожка, дальше идут обложки', () => {
        let ffprobe = [{codec_type: 'audio'}, {codec_type: 'video', width: 1920, height: 872}, {codec_type: 'video', width: 3840, height: 2160}]

        expect(TorrentQuality.torrent({info: {quality: 480}, ffprobe})).toBe('FHD')
    })

    test('раздача без general, info и ffprobe', () => {
        expect(TorrentQuality.torrent({})).toBe('')
    })
})
