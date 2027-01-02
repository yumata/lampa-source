import Controller from '../../../core/controller'
import Select from '../../select'
import Arrays from '../../../utils/arrays'
import Lang from '../../../core/lang'
import Utils from '../../../utils/utils'
import Html from './html'
import listener from './listener'

let tracks    = []
let subs      = []
let flows     = false
let qualities  = false
let translates = {}
let alternatives

function setAlternatives(handler, resolution){
    alternatives = handler
    if(handler){
        Html.elem('quality').removeClass('hide')
        Html.elem('tracks').removeClass('hide')
        if(resolution) Html.elem('quality').text(Utils.qualityToText(resolution))
    }
}

function present(menu, options){
    if(alternatives && alternatives(menu, options)) return
    if(options.items.length) Select.show(options)
}

function normalName(name){
    return name.replace(/^[0-9]+(\.)?([\t ]+)?/,'').replace(/\s#[0-9]+/,'')
}

function init(){
    /**
     * Выбор потока
     */
    Html.elem('flow').on('hover:enter',()=>{
        if(flows){
            let enabled = Controller.enabled().name

            Select.show({
                title: Lang.translate('player_flow'),
                items: flows,
                onSelect: (a)=>{
                    flows.forEach(element => {
                        element.enabled  = false
                        element.selected = false
                    })

                    a.enabled  = true
                    a.selected = true

                    Controller.toggle(enabled)

                    listener.send('flow',{url: a.url})
                },
                onBack: ()=>{
                    Controller.toggle(enabled)
                }
            })
        }
    })

    /**
     * Выбор качества
     */
    Html.elem('quality').text('auto').on('hover:enter',()=>{
        if(qualities || alternatives){
            let qs = []
            let nw = Html.elem('quality').text()

            if(Arrays.isArray(qualities)){
                qs = qualities
            }
            else{
                for(let i in qualities){
                    let qa = qualities[i]
                    let qu = typeof qa == 'object' ? qa.url : typeof qa == 'string' ? qa : ''
                    let lb = typeof qa == 'object' ? qa.label : ''

                    qs.push({
                        quality: i,
                        title: i + (lb ? '<sub>' + lb + '</sub>' : ''),
                        url: qu,
                        selected: nw == Utils.qualityToText(i),
                        call: typeof qa == 'object' ? qa.call : false,
                        instance: qa
                    })
                }
            }

            if(!qs.length && !alternatives) return

            let enabled = Controller.enabled().name

            present('quality',{
                title: Lang.translate('player_quality'),
                items: qs,
                onSelect: (a)=>{
                    if(a.call){
                        Controller.toggle(enabled)

                        a.call(a.instance, (url)=>{
                            Html.elem('quality').text(Utils.qualityToText(a.quality))

                            qs.forEach(q=>q.selected = false)

                            a.selected = true

                            listener.send('quality',{name: a.quality, url: url})

                            if(a.instance && a.instance.trigger) a.instance.trigger()
                        })
                    }
                    else{
                        Html.elem('quality').text(Utils.qualityToText(a.quality))

                        qs.forEach(q=>q.selected = false)

                        a.enabled = true
                        a.selected = true

                        if(!Arrays.isArray(qualities) || a.change_quality) listener.send('quality',{name: a.quality, url: a.url})

                        if(a.instance && a.instance.trigger) a.instance.trigger()

                        Controller.toggle(enabled)
                    }
                },
                onBack: ()=>{
                    Controller.toggle(enabled)
                }
            })
        }
    })

    /**
     * Выбор аудиодорожки
     */
    Html.elem('tracks').on('hover:enter',(e)=>{
        if(tracks.length || alternatives){
            tracks.forEach((element, p) => {
                let name = []
                let from = !element.ignore_translate && translates.tracks && Arrays.isArray(translates.tracks) && translates.tracks[p] ? translates.tracks[p] : element

                name.push(p + 1)
                name.push(normalName(from.language || from.name || Lang.translate('player_unknown')))

                if(from.label) name.push(normalName(from.label))

                if(from.extra){
                    if(from.extra.channels) name.push(from.extra.channels + ' Ch')
                    if(from.extra.fourCC) name.push(from.extra.fourCC)
                }

                element.title = name.join(' / ')
            })

            let enabled = Controller.enabled().name

            present('tracks',{
                title: Lang.translate('player_tracks'),
                items: tracks,
                onSelect: (a)=>{
                    tracks.forEach(element => {
                        element.enabled  = false
                        element.selected = false
                    })

                    a.enabled  = true
                    a.selected = true

                    Controller.toggle(enabled)

                    if(a.onSelect) a.onSelect(a)
                },
                onBack: ()=>{
                    Controller.toggle(enabled)
                }
            })
        }
    })

    /**
     * Выбор субтитров
     */
    Html.elem('subs').on('hover:enter',(e)=>{
        if(subs.length){
            if(subs[0].index !== -1){
                let any_select = subs.find(s=>s.selected)

                Arrays.insert(subs, 0, {
                    title: Lang.translate('player_disabled'),
                    selected: any_select ? false : true,
                    index: -1
                })
            }

            subs.forEach((element, p) => {
                if(element.index !== -1){
                    let track_num = element.extra && element.extra.track_num ? parseInt(element.extra.track_num) : element.index

                    let from = translates.subs && Arrays.isArray(translates.subs) && translates.subs[track_num] ? translates.subs[track_num] : element

                    element.title = p + ' / ' + normalName(from.language && from.label ? from.language + ' / ' + from.label : from.language || from.label || Lang.translate('player_unknown'))
                }
            })

            let enabled = Controller.enabled().name

            Select.show({
                title: Lang.translate('player_subs'),
                items: subs,
                onSelect: (a)=>{
                    subs.forEach(element => {
                        element.mode     = 'disabled'
                        element.selected = false
                    })

                    a.mode     = 'showing'
                    a.selected = true

                    listener.send('subsview',{status: a.index > -1})

                    Controller.toggle(enabled)

                    if(a.onSelect) a.onSelect(a)
                },
                onBack: ()=>{
                    Controller.toggle(enabled)
                }
            })
        }
    })

    Html.elem('mobile_more').on('hover:enter',(e)=>{
        let enabled = Controller.enabled().name
        let items   = []

        items.push({
            title: Lang.translate('player_quality'),
            template: 'selectbox_icon',
            icon: '<svg><use xlink:href="#sprite-hd"></use></svg>',
            onSelect: ()=>{
                Controller.toggle(enabled)
                
                Html.elem('quality').trigger('hover:enter')
            }
        })

        Html.render().find('.player-panel__tv-visible .button:not(.hide, .player-panel__fullscreen)').each((i, el)=>{
            let btn   = $(el)
            let icon  = btn.find('svg').clone().wrap('<div>').parent().html()
            let title = btn.find('.tooltip').text()

            if(!title) return

            items.push({
                title: title,
                template: 'selectbox_icon',
                icon,
                onSelect: ()=>{
                    Controller.toggle(enabled)

                    btn.trigger('hover:enter')
                }
            })
        })

        Select.show({
            title: Lang.translate('more'),
            items: items,
            onBack: ()=>{
                Controller.toggle(enabled)
            }
        })
    })
}

/**
 * Установить субтитры
 * @param {Array} su - массив субтитров
 */
function setSubtitles(su){
    if(!su) return

    subs = su

    Html.elem('subs').toggleClass('hide', !subs.length)
}

/**
 * Установить аудиодорожки
 * @param {Array} tr - массив аудиодорожек
 */
function setTracks(tr){
    if(!tr) return

    tracks = tr

    Html.elem('tracks').toggleClass('hide', false)
}

/**
 * Установить уровни качества из HLS
 * @param {Object} levels 
 * @param {String} current 
 */
function setLevels(levels, current){
    if(qualities && Object.keys(qualities).length) return

    qualities = levels

    Html.elem('quality').text(Utils.qualityToText(current))
}

/**
 * Установить выбор качества
 * @param {Object|Array} qs
 * @param {String} url
 */
function setQualities(qs, url){
    if(qs){
        Html.elem('quality').toggleClass('hide', false)

        qualities = qs

        for(let i in qs){
            let qa = qs[i]
            let qu = typeof qa == 'object' ? qa.url : typeof qa == 'string' ? qa : ''

            if(qu == url){
                Html.elem('quality').text(Utils.qualityToText(i))
                break
            }
        }
    }
}

/**
 * Установить переводы дорожек и субтитров
 * @param {Object} data - объект переводов
 */
function setTranslates(data){
    if(typeof data == 'object') translates = data
}

/**
 * Обновить переводы дорожек и субтитров
 * @param {String} where - tracks/subs
 * @param {Array} data - массив переводов
 */
function updateTranslate(where, data){
    if(!translates[where]) translates[where] = data
}

/**
 * Установить потоки
 * @param {Object} data - объект потоков
 */
function setFlows(data){
    flows = typeof data == 'object' ? data : false

    Html.elem('flow').toggleClass('hide', flows ? false : true)
}

/**
 * Проверить наличие качества
 * @returns {Boolean|Object|Array} - false если нет качества, иначе объект или массив качества
 */
function hasQuality(){
    return qualities || alternatives
}

function destroy(){
    alternatives = null
    tracks    = []
    subs      = []
    qualities  = false
    flows     = false
    translates = {}

    Html.elem('quality').text('auto')

    Html.elem('subs').toggleClass('hide',true)
    Html.elem('tracks').toggleClass('hide',true)
    Html.elem('flow').toggleClass('hide',true)
}

export default {
    setAlternatives,
    init,
    setSubtitles,
    setTracks,
    setLevels,
    setQualities,
    setTranslates,
    updateTranslate,
    setFlows,
    hasQuality,
    destroy
}
