import Controller from '../../core/controller'
import Lang from '../../core/lang'
import Display from './display'

/**
 * Строка ввода над клавиатурой: голос слева и набранный текст.
 * Общая для поиска, уточнения и ввода в настройках. Разметка окна:
 * .search__bar > .search__voice + .search__input и отдельно .search__keypad > .simple-keyboard
 */

/**
 * Собрать строку. Вызывать после keyboard.create().
 * Системное поле встаёт в строку на место текста, у него своя кнопка голоса
 * @param {jQuery} html - окно
 * @param {Keyboard} keyboard
 * @param {object} [params]
 * @param {boolean} [params.voice=true] - показывать кнопку голоса, если он доступен
 * @param {boolean} [params.find=true] - показывать лупу, если кнопки голоса нет
 */
function create(html, keyboard, params = {}){
    let voice = html.find('.search__voice')

    if(keyboard.system()){
        html.find('.search__input').remove()

        // «Готово» и «Отмена» остаются под строкой
        html.find('.search__bar').after(html.find('.simple-keyboard-buttons'))

        voice.replaceWith(html.find('.search__keypad'))
    }
    else if(params.voice !== false && keyboard.hasVoice()){
        let button = $('<div class="search__mic selector">' + Display.icons.mic + '</div>')

        button.on('hover:enter', ()=>keyboard.voice())

        keyboard.listener.follow('voice',(event)=>{
            button.toggleClass('record', event.record)
        })

        voice.append(button)
    }
    else if(params.find !== false) voice.append('<div class="search__mic">' + Display.icons.find + '</div>')
}

/**
 * Показать набранный текст или подсказку. При системном вводе текст показывает само поле
 * @param {jQuery} html - окно
 * @param {string} [value]
 */
function text(html, value){
    let field = html.find('.search__input')

    if(!field.length) return

    field.toggleClass('filled', Boolean(value)).text(value ? value.replace(/\s/g,'\u00a0') : Lang.translate('search_input') + '...')

    // Длинный текст: виден конец строки, где идёт набор
    field[0].scrollLeft = value ? field[0].scrollWidth : 0
}

/**
 * Перевести фокус с клавиатуры на кнопку голоса. «Вниз» возвращает на клавиатуру
 * @param {jQuery} html - окно
 * @param {Keyboard} keyboard
 */
function toggle(html, keyboard){
    let voice = html.find('.search__voice')

    if(!voice.find('.selector').length) return

    Controller.add('keyboard_voice',{
        toggle: ()=>{
            Controller.collectionSet(voice)
            Controller.collectionFocus(false, voice)
        },
        update: ()=>{},
        down: ()=>{
            keyboard.toggle()
        },
        back: ()=>{
            keyboard.listener.send('back')
        }
    })

    Controller.toggle('keyboard_voice')
}

export default {
    create,
    text,
    toggle
}
