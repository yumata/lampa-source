import Utils from '../../utils/utils'

/**
 * Наибольшее качество раздачи. Источники могут расходиться: парсер отдаёт info.quality 480
 * для раздачи, у которой в ffprobe видео 3840x1746
 * @param {string|null} title_resolution - качество из названия (TitleParser.general().resolution): 4K, FHD...
 * @param {number|string|null} info_quality - качество от парсера: 2160, 1080...
 * @param {{width: number, height: number}|null} video - видеодорожка из ffprobe
 * @returns {string} 4K, 2K, FHD, HD, SD, LD или пустая строка
 */
function resolution(title_resolution, info_quality, video) {
    let title_quality = [2160, 1440, 1080, 720, 480, 360].find(q => Utils.qualityToText(q + 'p') === title_resolution) || 0
    let video_quality = video ? Utils.resolutionToQuality(video.width, video.height) : 0
    let quality       = Math.max(title_quality, parseInt(info_quality) || 0, video_quality)

    return quality ? Utils.qualityToText(quality + 'p') : ''
}

/**
 * Качество раздачи из выдачи парсера, одно и то же для метки и фильтра
 * @param {object} element - раздача: general (TitleParser.general()), info, ffprobe
 * @returns {string} 4K, 2K, FHD, HD, SD, LD или пустая строка
 */
function torrent(element) {
    let general = element.general || {}
    let info    = element.info || {}
    let video   = (element.ffprobe || []).find(a => a.codec_type == 'video')

    return resolution(general.resolution, info.quality, video)
}

export default {
    resolution,
    torrent
}
