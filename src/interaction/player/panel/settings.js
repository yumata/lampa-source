import Controller from '../../../core/controller'
import Select from '../../select'
import Storage from '../../../core/storage/storage'
import Platform from '../../../core/platform'
import Lang from '../../../core/lang'
import Video from '../video'
import listener from './listener'

let last_action

/**
 * Показать настройки плеера
 */
function show(){
    let speed = Storage.get('player_speed','default')
    let items = [
        {
            title: Lang.translate('player_video_size'),
            subtitle: Lang.translate('player_size_' + Storage.get('player_size','default') + '_title'),
            method: 'size'
        },
        {
            title: Lang.translate('player_video_speed'),
            subtitle: speed == 'default' ? Lang.translate('player_speed_default_title') : speed,
            method: 'speed'
        },
        {
            title: Lang.translate('player_share_title'),
            subtitle: Lang.translate('player_share_descr'),
            method: 'share'
        },
        {
            title: Lang.translate('player_segments_title'),
            subtitle: Lang.translate('player_segments_descr'),
            method: 'segments'
        },
        {
            title: Lang.translate('settings_player_subs'),
            method: 'subs'
        }
    ]

    if(Storage.field('player_normalization')){
        items.push({
            title: Lang.translate('player_normalization'),
            separator: true
        })

        let preset = Storage.get('player_normalization_preset','normal')

        items.push({
            title: Lang.translate('player_normalization_level_title'),
            subtitle: levelName(Storage.get('player_normalization_level','auto'), true),
            method: 'normalization_level'
        })

        items.push({
            title: Lang.translate('player_normalization_preset_title'),
            subtitle: Lang.translate('player_normalization_preset_' + preset),
            method: 'normalization_preset'
        })

        if(preset == 'voice' || preset == 'loud'){
            items.push({
                title: Lang.translate('player_normalization_' + preset + '_title'),
                subtitle: Lang.translate('player_normalization_step_' + Storage.get('player_normalization_' + preset,'medium')),
                method: 'normalization_strength'
            })
        }
        else{
            items.push({
                title: Lang.translate('player_normalization_power_title'),
                subtitle: Lang.translate('player_normalization_step_' + Storage.get('player_normalization_power','hight')),
                method: 'normalization_power'
            })

            items.push({
                title: Lang.translate('player_normalization_smooth_title'),
                subtitle: Lang.translate('player_normalization_step_' + Storage.get('player_normalization_smooth','medium')),
                method: 'normalization_smooth'
            })

            items.push({
                title: Lang.translate('player_normalization_type_title'),
                subtitle: Lang.translate('player_normalization_type_' + Storage.get('player_normalization_type','all')),
                method: 'normalization_type'
            })
        }
    }

    if(last_action){
        // Пункта может не быть: после смены присета набор настроек нормализации другой
        let last_item = items.find(a => a.method == last_action)

        if(last_item) last_item.selected = true
    }

    Select.show({
        title: Lang.translate('title_settings'),
        items,
        nomark: true,
        onSelect: (a) => {
            last_action = a.method

            if(a.method == 'size') selectSize()
            if(a.method == 'speed') selectSpeed()
            if(a.method == 'normalization_power') selectNormalizationStep('power','hight')
            if(a.method == 'normalization_smooth') selectNormalizationStep('smooth','medium')
            if(a.method == 'normalization_type') selectNormalizationType()
            if(a.method == 'normalization_level') selectNormalizationLevel()
            if(a.method == 'normalization_preset') selectNormalizationPreset()
            if(a.method == 'normalization_strength') selectNormalizationStrength()
            if(a.method == 'segments') selectSegments()
            if(a.method == 'subs') selectSubs()
            if(a.method == 'share'){
                Controller.toggle(Platform.screen('mobile') ? 'player' : 'player_panel')

                listener.send('share',{})
            }
        },
        onBack: () => {
            Controller.toggle(Platform.screen('mobile') ? 'player' : 'player_panel')
        }
    })
}

function selectSubs(){
    let items = [
        {
            title: Lang.translate('settings_player_subs_size'),
            subtitle: Lang.translate('settings_player_subs_size_descr'),
            name: 'subtitles_size'
        },
        {
            title: Lang.translate('settings_player_subs_stroke_use'),
            subtitle: Lang.translate('settings_player_subs_stroke_use_descr'),
            name: 'subtitles_stroke'
        },
        {
            title: Lang.translate('settings_player_subs_backdrop_use'),
            subtitle: Lang.translate('settings_player_subs_backdrop_use_descr'),
            name: 'subtitles_backdrop'
        },
        {
            title: Lang.translate('settings_rest_time'),
            name: 'player_subs_shift_time'
        }
    ]

    Select.show({
        title: Lang.translate('settings_player_subs'),
        items: items,
        nohide: true,
        onBack: show,
        onSelect: (a) => {
            let subitems = []

            if(a.name == 'subtitles_size'){
                subitems = [
                    {title: Lang.translate('settings_param_subtitles_size_small'), value: 'small'},
                    {title: Lang.translate('settings_param_subtitles_size_normal'), value: 'normal'},
                    {title: Lang.translate('settings_param_subtitles_size_bigger'), value: 'large'}
                ]
            }

            if(a.name == 'subtitles_stroke' || a.name == 'subtitles_backdrop'){
                subitems = [
                    {title: Lang.translate('settings_param_yes'), value: 'true'},
                    {title: Lang.translate('settings_param_no'), value: 'false'}
                ]
            }

            if(a.name == 'player_subs_shift_time'){
                subitems = [-120, -90, -60, -30, -10, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 10, 30, 60, 90, 120]

                subitems = subitems.map(i => {
                    return {
                        title: (i > 0 ? '+' : '') + i + ' sec.',
                        value: i,
                        selected: Storage.get('player_subs_shift_time','0') == i
                    }
                })
            }
            else{
                subitems.forEach(i => {
                    i.selected = (Storage.field(a.name) + '') == i.value
                })
            }

            Select.show({
                title: a.title,
                items: subitems,
                nohide: true,
                onBack: selectSubs,
                onSelect: (b) => {
                    Storage.set(a.name, b.value)

                    listener.send('subs',{type: a.name, value: b.value})

                    // Как «Назад»: onBack перерисует родителя. Новый show() положил бы его в стек поверх этого окна
                    Select.close()
                }
            })
        }
    })
}

function selectSegments(){
    let items = [
        {
            title: Lang.translate('player_segments_ad_title'),
            name: 'ad',
            subtitle: Lang.translate('player_segments_value_' + Storage.get('player_segments_ad','auto')),
        },
        {
            title: Lang.translate('player_segments_skip_title'),
            name: 'skip',
            subtitle: Lang.translate('player_segments_value_' + Storage.get('player_segments_skip','auto')),
        },
    ]

    Select.show({
        title: Lang.translate('player_segments_title'),
        items: items,
        nohide: true,
        onBack: show,
        onSelect: (a) => {
            Select.show({
                title: a.title,
                items: [
                    {title: Lang.translate('player_segments_value_auto'), value: 'auto', selected: Storage.get('player_segments_'+a.name,'auto') == 'auto'},
                    {title: Lang.translate('player_segments_value_user'), value: 'user', selected: Storage.get('player_segments_'+a.name,'auto') == 'user'},
                    {title: Lang.translate('player_segments_value_none'), value: 'none', selected: Storage.get('player_segments_'+a.name,'auto') == 'none'}
                ],
                nohide: true,
                onBack: selectSegments,
                onSelect: (b) => {
                    Storage.set('player_segments_'+a.name, b.value)

                    listener.send('segments',{type: a.name, value: b.value})

                    Select.close()
                }
            })
        }
    })
}

function selectNormalizationType(){
    let select = Storage.get('player_normalization_type','all')

    let items = [
        {title: Lang.translate('player_normalization_type_all'), value: 'all', selected: select == 'all'},
        {title: Lang.translate('player_normalization_type_up'), value: 'up', selected: select == 'up'},
        {title: Lang.translate('player_normalization_type_down'), value: 'down', selected: select == 'down'}
    ]

    Select.show({
        title: Lang.translate('player_normalization_type_title'),
        items: items,
        nohide: true,
        onBack: show,
        onSelect: (a) => {
            Storage.set('player_normalization_type', a.value)

            listener.send('normalization',{type: 'type', value: a.value})

            Select.close()
        }
    })
}

/**
 * Название уровня общей громкости
 * @param {string|number} value - none | auto | 3 | 6 | 9 | 12
 * @param {boolean} now - для «Авто» дописать, сколько добавлено сейчас
 */
function levelName(value, now){
    let db = (num)=> '+' + num + ' ' + Lang.translate('player_normalization_level_db')

    if(value == 'none') return Lang.translate('player_normalization_level_none')

    if(value != 'auto') return db(value)

    let name  = Lang.translate('player_normalization_level_auto')
    let norm  = now && Video.normalization()
    let boost = norm ? Math.round(norm.boost()) : 0

    return boost > 0 ? name + ' (' + db(boost) + ')' : name
}

function selectNormalizationLevel(){
    let select = Storage.get('player_normalization_level','auto')

    let items = ['none','auto','3','6','9','12'].map(value => {
        return {
            title: levelName(value),
            subtitle: value == 'auto' ? Lang.translate('player_normalization_level_auto_descr') : '',
            value: value,
            selected: select == value
        }
    })

    Select.show({
        title: Lang.translate('player_normalization_level_title'),
        items: items,
        nohide: true,
        onBack: show,
        onSelect: (a) => {
            Storage.set('player_normalization_level', a.value)

            listener.send('normalization',{type: 'level', value: a.value})

            Select.close()
        }
    })
}

function selectNormalizationPreset(){
    let select = Storage.get('player_normalization_preset','normal')

    let items = [
        {
            title: Lang.translate('player_normalization_preset_normal'),
            subtitle: Lang.translate('player_normalization_preset_normal_descr'),
            value: 'normal',
            selected: select == 'normal'
        },
        {
            title: Lang.translate('player_normalization_preset_voice'),
            subtitle: Lang.translate('player_normalization_preset_voice_descr'),
            value: 'voice',
            selected: select == 'voice'
        },
        {
            title: Lang.translate('player_normalization_preset_loud'),
            subtitle: Lang.translate('player_normalization_preset_loud_descr'),
            value: 'loud',
            selected: select == 'loud'
        }
    ]

    Select.show({
        title: Lang.translate('player_normalization_preset_title'),
        items: items,
        nohide: true,
        onBack: show,
        onSelect: (a) => {
            Storage.set('player_normalization_preset', a.value)

            listener.send('normalization',{type: 'preset', value: a.value})

            Select.close()
        }
    })
}

/**
 * Сила текущего присета нормализации (voice / loud), хранится в player_normalization_{присет}
 */
function selectNormalizationStrength(){
    let preset = Storage.get('player_normalization_preset','normal')
    let select = Storage.get('player_normalization_' + preset,'medium')

    let items = ['low','medium','hight'].map(value => {
        return {
            title: Lang.translate('player_normalization_step_' + value),
            value: value,
            selected: select == value
        }
    })

    Select.show({
        title: Lang.translate('player_normalization_' + preset + '_title'),
        items: items,
        nohide: true,
        onBack: show,
        onSelect: (a) => {
            Storage.set('player_normalization_' + preset, a.value)

            listener.send('normalization',{type: preset, value: a.value})

            Select.close()
        }
    })
}

function selectNormalizationStep(type, def){
    let select = Storage.get('player_normalization_'+type, def)

    let items = [
        {title: Lang.translate('player_normalization_step_none'), value: 'none', selected: select == 'none'},
        {title: Lang.translate('player_normalization_step_low'), value: 'low', selected: select == 'low'},
        {title: Lang.translate('player_normalization_step_medium'), value: 'medium', selected: select == 'medium'},
        {title: Lang.translate('player_normalization_step_hight'), value: 'hight', selected: select == 'hight'}
    ]

    Select.show({
        title: Lang.translate('player_normalization_'+type+'_title'),
        items: items,
        nohide: true,
        onBack: show,
        onSelect: (a) => {
            Storage.set('player_normalization_'+type, a.value)

            listener.send('normalization',{type: type, value: a.value})

            Select.close()
        }
    })
}

function selectSize(){
    let select = Storage.get('player_size','default')

    let items = [
        {
            title: Lang.translate('player_size_default_title'),
            subtitle: Lang.translate('player_size_default_descr'),
            value: 'default',
            selected: select == 'default'
        },
        {
            title: Lang.translate('player_size_cover_title'),
            subtitle: Lang.translate('player_size_cover_descr'),
            value: 'cover',
            selected: select == 'cover'
        }
    ]

    if(Platform.is('orsay') && Storage.field('player') == 'orsay'){
        items.splice(1,1)
    }

    if(!(Platform.is('tizen') && Storage.field('player') == 'tizen')){
        items = items.concat([
            {
                title: Lang.translate('player_size_fill_title'),
                subtitle: Lang.translate('player_size_fill_descr'),
                value: 'fill',
                selected: select == 'fill'
            },
            {
                title: Lang.translate('player_size_s115_title'),
                subtitle: Lang.translate('player_size_s115_descr'),
                value: 's115',
                selected: select == 's115'
            },
            {
                title: Lang.translate('player_size_s130_title'),
                subtitle: Lang.translate('player_size_s130_descr'),
                value: 's130',
                selected: select == 's130'
            },
            {
                title: Lang.translate('player_size_v115_title'),
                subtitle: Lang.translate('player_size_v115_descr'),
                value: 'v115',
                selected: select == 'v115'
            },
            {
                title: Lang.translate('player_size_v130_title'),
                subtitle: Lang.translate('player_size_v130_descr'),
                value: 'v130',
                selected: select == 'v130'
            }
        ])
    }
    else{
        if(select == 's130' || select == 'fill'){
            items[0].selected = true
        }
    }

    Select.show({
        title: Lang.translate('player_video_size'),
        items: items,
        nohide: true,
        onSelect: (a) => {
            listener.send('size',{size: a.value})
        },
        onBack: show
    })
}

function selectSpeed(){
    let select = Storage.get('player_speed','default')

    let items = [
        {title: '0.25', value: '0.25'},
        {title: '0.50', value: '0.50'},
        {title: '0.75', value: '0.75'},
        {title: Lang.translate('player_speed_default_title'), value: 'default'},
        {title: '1.25', value: '1.25'},
        {title: '1.50', value: '1.50'},
        {title: '1.75', value: '1.75'},
        {title: '2', value: '2'},
    ]

    if(Platform.is('tizen') && Storage.field('player') == 'tizen' || (Platform.is('orsay') && Storage.field('player') == 'orsay')){
        items = [
            {
                title: Lang.translate('player_speed_default_title'),
                value: 'default',
                selected: select == 'default'
            },
            {
                title: '2',
                subtitle: Platform.is('orsay') && Storage.field('player') == 'orsay' ? Lang.translate('player_speed_two_descr') : '',
                value: '2'
            }
        ]
    }

    let any

    items.forEach(e => {
        if(e.value == select){
            any = true

            e.selected = true
        }
    })

    if(!any){
        Storage.set('player_speed','default')

        if(items.length == 3) items[0].selected = true
        else items[3].selected = true
    }

    Select.show({
        title: Lang.translate('player_video_speed'),
        items: items,
        nohide: true,
        onSelect: (a) => {
            Storage.set('player_speed', a.value)

            listener.send('speed',{speed: a.value})

            Select.close()
        },
        onBack: show
    })
}

export default {
    listener,
    show 
}
