import Controller from '../../core/controller'
import Subscribe from '../../utils/subscribe'
import Noty from '../noty'
import Platform from '../../core/platform'
import Android from '../../core/android'
import Storage from '../../core/storage/storage'
import Keypad from '../../core/keypad'
import Lang from '../../core/lang'
import Layers from './layers'
import Display from './display'
import Navigation from './navigation'
import Caret from './caret'
import Arrays from '../../utils/arrays'
import Select from '../select'
import Utils from '../../utils/utils'

/**
 * Виртуальная клавиатура
 * @param {object} [params] - параметры клавиатуры
 * @param {string} [params.layout] - имя слоя клавиатуры из Layers (default, extended, full, ru, en и т.д.) или сам слой
 * @param {boolean} [params.textarea=false] - использовать textarea вместо input (для мобильных устройств)
 * @param {boolean} [params.nomic=false] - отключить микрофон
 * @param {string} [params.keyboard] - тип клавиатуры (lampa или simple)
 * @return {Keyboard}
 */
function Keyboard(params = {}){
    let _keyClass = window.SimpleKeyboard.default,
        _keyboard

    let _lang_codes = {
        'ru': 'ru-RU',
        'en': 'en-US',
        'be': 'be-BY',
        'uk': 'uk-UA',
        'zh': 'zh-CN',
        'bg': 'bg-BG',
        'pt': 'pt-PT',
        'cs': 'cs-CZ'
    }

    let last
    let ime
    let recognition
    let simple = Storage.field('keyboard_type') !== 'lampa'
    let input
    let last_value
    let height = window.innerHeight
    let mobile = Platform.screen('mobile') && params.textarea
    let is_electron = Platform.is('electron')
    let navigation = new Navigation()
    let caret = null // позиция курсора; null — в конце текста, следует за набором
    let typed = 0 // длина текста до нажатия клавиши

    if(params.keyboard){
        simple = params.keyboard !== 'lampa'
    }

    if(Platform.screen('mobile')) simple = true

    this.listener = Subscribe()
    
    this.create = function(){
        if(simple){
            input = $('<input type="text" id="orsay-keyboard" autocomplete="off" name="random_field_'+Utils.uid()+'" class="simple-keyboard-input selector" placeholder="'+Lang.translate('search_input')+'..." />')

            if(mobile){
                input = $('<textarea id="orsay-keyboard" autocomplete="off" name="random_field_'+Utils.uid()+'" class="simple-keyboard-input selector" placeholder="'+Lang.translate('search_input')+'..." /></textarea>')

                input.on('input',()=>{
                    input[0].style.height = 'auto';
                    input[0].style.height = (input[0].scrollHeight) + 'px';
                })
            }

            let time_blur  = 0
            let time_focus = 0
            let stated,ended

            if (Platform.is('orsay')) {
                ime = new IMEShell_Common()
                if ($('.settings-input--free').length > 0) {
                    ime.setUseNumberMode(true);
                } 
                ime.inputboxID = 'orsay-keyboard'
                ime.setUseIMEDim(false)
                ime.setMaxlength(256)
                ime.inputTitle = Lang.translate('search_input') + "..."
                ime.onKeyPressFunc = (key, str, id) => {
                    switch (key) {
                        case (29443): // Enter Key
                        case (88): //return
                        case (45): //exit 
                            this.listener.send('enter')
                            ime.onClose()
                            input.blur()
                            break;
                    }
                }
                ime.setOnTextChangeFunc = (e) => {                   
                    input.val(e)
                    let now_value = input.val()
                    if (last_value !== now_value) {
                        last_value = now_value
                        stated = ended = false
                        this.listener.send('change', { value: now_value })
                    }
                }                              
            }

            input.on('keyup change input keypress',(e)=>{              
                let now_value = input.val()

                if(last_value !== now_value){
                    last_value = now_value

                    stated = ended = false

                    this.listener.send('change', {value: now_value})
                }
            })

            input.on('blur',()=>{
                Keypad.enable()

                time_blur = Date.now()

                if(Platform.is('android') && Platform.screen('tv')) input.attr('disabled','true')

                this.listener.send('blur')
            })

            input.on('focus',()=>{               
                if(!Platform.is('apple_tv')) Keypad.disable()

                time_focus = Date.now()
                
                if(!(Platform.is('browser') || Platform.desktop())) this.listener.send('focus')
            })

            input.on('keyup',(e)=>{
                if(time_focus + 1000 > Date.now()) return

                let keys = [13,65376,29443,117,65385,461,27]
                let valu = input.val()
                let cart = e.target.selectionStart

                if(keys.indexOf(e.keyCode) >= 0 && !(Utils.isTouchDevice() && params.textarea && Platform.screen('mobile'))){
                    e.preventDefault()

                    console.log('Keyboard','blur key:',e.keyCode, 'value:',valu)
                    
                    input.blur()
                }

                if((e.keyCode == 13 || e.keyCode == 65376) && !(Utils.isTouchDevice() && params.textarea && Platform.screen('mobile'))) this.listener.send('enter')

                if(e.keyCode == 37 && cart == 0 && height == window.innerHeight){
                    if(stated) input.blur(), this.listener.send('left')

                    stated = true
                    ended  = false
                }

                if(e.keyCode == 39 && cart >= valu.length && height == window.innerHeight){
                    if(ended) input.blur(), this.listener.send('right')

                    ended  = true
                    stated = false
                }

                if(e.keyCode == 40){
                    if(height == window.innerHeight) input.blur(), this.listener.send('down')
                }

                if(e.keyCode == 38){
                    if(height == window.innerHeight) input.blur(), this.listener.send('up')
                }
            })

            input.on('hover:focus',()=>{
                if (Platform.is('orsay')) ime.onShow() 
                input.removeAttr('disabled')
                input.focus()
            })

            input.on('hover:enter',()=>{
                if(time_blur + 1000 < Date.now()) {
                    if (Platform.is('orsay')) ime.onShow() 
                    input.focus()

                    if(Platform.is('apple_tv')) window.location.assign('lampa://openkeyboard')
                }
            })

            let keyboard = $('.simple-keyboard')

            if(!is_electron && !Platform.is('orsay') && !Platform.is('apple_tv') && (window.SpeechRecognition || window.webkitSpeechRecognition) && !params.nomic && Platform.screen('tv')){
                let mic = $('<div class="selector simple-keyboard-mic">' + Display.icons.mic + '</div>')

                mic.on('hover:enter', this.voice.bind(this))

                keyboard.addClass('simple-keyboard--with-mic').append(mic)
            }

            keyboard.append(input)

            if(mobile) keyboard.addClass('simple-keyboard--with-textarea')

            if(Platform.screen('mobile') || Platform.mouse()){
                let buttons = $('<div class="simple-keyboard-buttons"><div class="simple-keyboard-buttons__enter">'+Lang.translate('ready')+'</div><div class="simple-keyboard-buttons__cancel">'+Lang.translate('cancel')+'</div></div>')

                buttons.find('.simple-keyboard-buttons__enter').on('click',()=>{
                    input.blur()

                    this.listener.send('enter')
                })

                buttons.find('.simple-keyboard-buttons__cancel').on('click',()=>{
                    if(params.confirmOnly !== true) this.value('')

                    Controller.back()
                })

                $('.simple-keyboard').append(buttons)
            }
        }
        else{
            // Копия: слои ниже меняются и дополняются, а исходные раскладки общие для всех клавиатур
            let layout = Arrays.clone(typeof params.layout == 'string' ? Layers.get(params.layout) : params.layout || Layers.get('default'))
            let press  = Date.now()

            if(is_electron){
                Arrays.getKeys(layout).forEach((code)=>{
                    layout[code] = layout[code].map((row)=>row.replace('{MIC}', '').replace(/\s{2,}/g, ' ').trim())
                })
            }

            let lang  = Storage.get('keyboard_default_lang', Storage.get('language','ru'))
            let code  = lang == 'ru' ? 'default' : layout[lang] ? lang : layout.en ? 'en' : 'default'
            let start = Layers.name(layout, code, Storage.get('keyboard_order', '') == 'abc')

            _keyboard = new _keyClass({
                display: this._display(layout, start),

                layout: layout,

                layoutName: start,

                onRender: this._grid,

                onChange: (value)=>{
                    if(caret !== null) caret += value.length - typed

                    this.listener.send('change', {value: value})
                },
                onKeyPress: (button)=>{
                    // Библиотека вставляет букву в свою позицию, но сбрасывает её при каждом нажатии на пульте
                    typed = _keyboard.getInput().length

                    _keyboard.setCaretPosition(caret)

                    if(Date.now() - press < 100) return

                    press = Date.now()

                    if (button === "{SHIFT}" || button === "{SIM}" || button === "{ABC}" || button === "{ORDER}") this._handle(button)
                    else if(button === '{MIC}') this.voice()
                    else if(button === '{LANG}'){
                        let codes = Lang.codes()
                        let items = []
                        let select_code = Layers.parse(_keyboard.options.layoutName).code

                        items.push({
                            title: codes.ru,
                            value: 'default',
                            selected: select_code == 'default'
                        })

                        Arrays.getKeys(codes).forEach((code)=>{
                            if(layout[code]){
                                items.push({
                                    title: codes[code],
                                    value: code,
                                    selected: select_code == code
                                })
                            }
                        })

                        setTimeout(()=>{
                            Select.show({
                                title: Lang.translate('title_choice_language'),
                                items: items,
                                onSelect: (item)=>{
                                    Select.hide()

                                    Storage.set('keyboard_default_lang', item.value)

                                    let shifted = Layers.parse(_keyboard.options.layoutName).shift

                                    this._show(Layers.name(layout, item.value, Storage.get('keyboard_order', '') == 'abc', shifted))

                                    last = false

                                    _keyboard.options.lastLayerSelect = _keyboard.options.layoutName
                            
                                    Controller.toggle('keybord')

                                    Controller.collectionFocus($('.simple-keyboard [data-skbtn="{LANG}"]')[0], $('.simple-keyboard'))
                                },
                                onBack: ()=>{
                                    Select.hide()

                                    Controller.toggle('keybord')
                                }
                            })
                        },300)
                    }
                    else if(button === '{SPACE}'){
                        this._edit(Caret.insert(_keyboard.getInput(), this.caret(), ' '))
                    }
                    else if(button === '{BKSP}'){
                        this.erase()
                    }
                    else if(button === '{ENTER}' || button === '{SEARCH}'){
                        this.listener.send('enter')
                    }
                }
            })
        }

        this.speechRecognition()
    }

    /**
     * Системный ввод (обычное поле) вместо клавиш lampa
     * @return {boolean}
     */
    this.system = function(){
        return simple
    }

    /**
     * Доступен ли голосовой ввод. Известно после create()
     * @return {boolean}
     */
    this.hasVoice = function(){
        return !is_electron && !params.nomic && Boolean(Platform.is('android') || recognition)
    }

    /**
     * Начать голосовой ввод или остановить текущий
     */
    this.voice = function(){
        if(!this.hasVoice()) return

        if(Platform.is('android')){
            Android.voiceStart()

            window.voiceResult = this.value.bind(this)
        }
        else{
            try{
                if(recognition.record) recognition.stop()
                else recognition.start()
            }
            catch(e){
                recognition.stop()
            }
        }
    }

    this.speechRecognition = function(){

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition

        console.log('Speech', 'status:', SpeechRecognition ? true : false)

        if(SpeechRecognition){
            recognition = new SpeechRecognition()
            recognition.continuous = false
            recognition.lang = _lang_codes[Storage.get('language','ru')] || 'en-US'

            console.log('Speech', 'lang:', recognition.lang)

            recognition.addEventListener("start", ()=>{
                console.log('Speech', 'start')

                $('.simple-keyboard').attr('record', true)

                $('.simple-keyboard-mic').addClass('record')

                recognition.record = true

                this.listener.send('voice', {record: true})

                Noty.show(Lang.translate('keyboard_listen'))
            })

            recognition.addEventListener("end", ()=>{
                console.log('Speech', 'end')

                $('.simple-keyboard').attr('record', false)

                $('.simple-keyboard-mic').removeClass('record')

                recognition.record = false

                this.listener.send('voice', {record: false})
            })

            recognition.addEventListener("result", (event)=>{
                console.log('Speech', 'result:', event.resultIndex, event.results[event.resultIndex])

                let current    = event.resultIndex
                let transcript = event.results[current][0].transcript

                console.log('Speech', 'transcript:', transcript)

                if(transcript.toLowerCase().trim() === "stop recording") {
                    recognition.stop()
                }
                else {
                    if(transcript.toLowerCase().trim() === "reset input") {
                        this.value('')
                    }
                    else {
                        this.value(transcript)
                    }
                }
            })

            recognition.addEventListener("error", (event)=>{
                console.log('Speech', 'error:', event)

                if (event.error == 'not-allowed') {
                    Noty.show(Lang.translate('keyboard_nomic'))
                }
                else {
                    recognition.stop()
                }
            })
        }
        else{
            // На Android голос идёт через приложение, браузерное распознавание не нужно
            if(!Platform.is('android')) $('.simple-keyboard').attr('nomic', true)
        }
    }

    /**
     * Позиция курсора в тексте. Только для клавиш lampa, системное поле ведёт курсор само
     * @return {number}
     */
    this.caret = function(){
        return caret === null ? _keyboard.getInput().length : caret
    }

    /**
     * Поставить курсор
     * @param {number} position
     */
    this.moveCaret = function(position){
        let length = _keyboard.getInput().length

        caret = position >= length ? null : Math.max(0, position)

        this.listener.send('caret', {position: this.caret()})
    }

    /**
     * Сдвинуть курсор на символ
     * @param {number} direction - -1 влево, 1 вправо
     * @return {boolean} false, если курсор уже на краю
     */
    this.stepCaret = function(direction){
        let from = this.caret()
        let to   = Caret.step(_keyboard.getInput(), from, direction)

        if(to === from) return false

        this.moveCaret(to)

        return true
    }

    /**
     * Стереть символ слева от курсора. Только для клавиш lampa, в системном поле стирает система
     */
    this.erase = function(){
        if(!simple && this.caret() > 0) this._edit(Caret.erase(_keyboard.getInput(), this.caret()))
    }

    /**
     * Правка на месте курсора
     * @param {{value:string, position:number}} result
     */
    this._edit = function(result){
        _keyboard.setInput(result.value)

        last_value = result.value

        caret = result.position >= result.value.length ? null : result.position

        this.listener.send('change', {value: result.value})
    }

    /**
     * Задать весь текст. Курсор встаёт в конец
     * @param {string} value
     */
    this.value = function(value){
        caret = null

        if(simple){
            input.val(value)

            if(mobile){
                input[0].style.height = 'auto';
                input[0].style.height = (input[0].scrollHeight) + 'px';
            }
        } 
        else _keyboard.setInput(value)

        last_value = value

        this.listener.send('change', {value: value})
    }

    this._layout = function(){
        let keys = $('.simple-keyboard .hg-button').addClass('selector')

        Controller.collectionSet($('.simple-keyboard'))

        Controller.collectionFocus(last || keys[0], $('.simple-keyboard'))

        $('.simple-keyboard .hg-button:not(.binded)').on('hover:enter',function(e){
            Controller.collectionFocus($(this)[0])

            _keyboard.handleButtonClicked($(this).attr('data-skbtn'),e)
        }).on('hover:focus', (e)=>{
            last = e.target

            this.listener.send('hover', {button: e.target})
        })

        keys.addClass('binded')
    }

    /**
     * Подписи клавиш для слоя: код языка и порядок букв зависят от него
     * @param {object} layout - раскладка
     * @param {string} layer - имя слоя
     * @return {object}
     */
    this._display = function(layout, layer){
        let code = Layers.parse(layer).code

        return Display.labels({
            lang: (code == 'default' ? 'ru' : code).toUpperCase(),
            order: Layers.orderTitle(layout, layer)
        })
    }

    /**
     * Разложить клавиши по сетке. Вызывается после каждой отрисовки слоя:
     * SimpleKeyboard создаёт клавиши заново и сбрасывает классы контейнера
     */
    this._grid = function(){
        let keyboard = $('.simple-keyboard')

        keyboard.addClass('hg-style-' + (typeof params.layout == 'string' ? params.layout : 'default'))

        Display.grid(keyboard)
    }

    /**
     * Показать слой. Слой с заглавными буквами создаётся при первом обращении
     * @param {string} layer - имя слоя
     */
    this._show = function(layer){
        let layout = _keyboard.options.layout
        let parsed = Layers.parse(layer)

        if(parsed.shift && !layout[layer]) layout[layer] = Layers.upper(layout[Layers.name(layout, parsed.code, parsed.abc)])

        $('.simple-keyboard').attr('shifted', parsed.shift)

        _keyboard.setOptions({
            layoutName: layer,
            display: this._display(layout, layer)
        })
    }

    this._handle = function(button){
        let current = _keyboard.options.layoutName,
            parsed  = Layers.parse(current),
            layout  = _keyboard.options.layout,
            layer   = 'default',
            focus

        if(button == '{SHIFT}'){
            layer = Layers.name(layout, parsed.code, parsed.abc, !parsed.shift)
        }
        else if(button == '{ORDER}'){
            Storage.set('keyboard_order', parsed.abc ? '' : 'abc')

            layer = Layers.name(layout, parsed.code, !parsed.abc, parsed.shift)
        }
        else if(button == '{SIM}'){
            layer = 'sim'
            focus = '{ABC}'

            _keyboard.options.lastLayerSelect = current
        }
        else if(button == '{ABC}'){
            layer = _keyboard.options.lastLayerSelect || 'default'
            focus = '{SIM}'
        }

        this._show(layer)

        last = false

        Controller.toggle('keybord')

        Controller.collectionFocus($('.simple-keyboard [data-skbtn="'+(focus || button)+'"]')[0], $('.simple-keyboard'))
    }

    /**
     * Клавиши по рядам сверху вниз
     * @return {Array<Array<HTMLElement>>}
     */
    this._rows = function(){
        return $('.simple-keyboard .hg-row').toArray().map(row=>$(row).find('.hg-button.selector').toArray())
    }

    /**
     * Вверх/вниз. По клавишам lampa — в соседний ряд (см. navigation.js),
     * в simple-режиме (поле ввода и микрофон) — куда ведёт Navigator.
     * Если идти некуда, событие уходит наружу
     * @param {string} direction - up или down
     */
    this._vertical = function(direction){
        let target = simple ? Navigator.canmove(direction) : navigation.move(this._rows(), Navigator.getFocusedElement(), direction)

        if(target) Navigator.focus(target)
        else this.listener.send(direction)
    }

    /**
     * Влево/вправо. По клавишам lampa — по кругу внутри ряда,
     * в simple-режиме — куда ведёт Navigator, с края событие уходит наружу
     * @param {string} direction - left или right
     */
    this._horizontal = function(direction){
        let target = simple ? false : navigation.side(this._rows(), Navigator.getFocusedElement(), direction)

        if(target) Navigator.focus(target)
        else if(Navigator.canmove(direction)) Navigator.move(direction)
        else this.listener.send(direction)
    }

    this.toggle = function(){
        Controller.add('keybord',{
            toggle: ()=>{
                if(simple){
                    Controller.collectionSet($('.simple-keyboard'))
                    Controller.collectionFocus(mobile ? $('.simple-keyboard-input') : false, $('.simple-keyboard'))
                } 
                else this._layout()
            },
            update: ()=>{},
            up: ()=>{
                this._vertical('up')
            },
            down: ()=>{
                this._vertical('down')
            },
            left: ()=>{
                this._horizontal('left')
            },
            right: ()=>{
                this._horizontal('right')
            },
            // STOP на пульте
            stop: ()=>{
                this.erase()
            },
            back: ()=>{
                this.listener.send('back')
            }
        })

        Controller.toggle('keybord')
    }


    this.destroy = function(){
        try{
            if(simple){
                input.remove()
            } 
            else _keyboard.destroy()

            if(recognition) recognition.stop()
        }
        catch(e){}
        
        this.listener.destroy()

        Keypad.enable()
    }
}

export default Keyboard