import Controller from '../../core/controller'
import Lang from '../../core/lang'
import Display from './display'
import {nearest} from './navigation'

/**
 * Строка ввода над клавиатурой: голос слева и набранный текст с курсором.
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

        return
    }

    createField(html, keyboard)

    if(params.voice !== false && keyboard.hasVoice()){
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
 * Поле с курсором: текст до него, сам курсор и текст после
 */
function createField(html, keyboard){
    let field = html.find('.search__input')

    field.empty().append(document.createTextNode(''), '<span class="search__caret"></span>', document.createTextNode(''))

    field.on('hover:enter', ()=>keyboard.toggle())

    // Клик мышью или касание ставит курсор на это место
    field.on('click', (e)=>{
        if(!field.hasClass('filled')) return

        keyboard.moveCaret(locate(field[0], e.clientX))
        keyboard.toggle()
    })

    keyboard.listener.follow('caret', (event)=>{
        draw(field[0], field[0].firstChild.data + field[0].lastChild.data, event.position)
    })

    text(html, '')
}

/**
 * Разложить текст вокруг курсора и держать курсор на виду
 */
function draw(field, value, position){
    field.firstChild.data = value.slice(0, position)
    field.lastChild.data  = value.slice(position)

    let box   = field.getBoundingClientRect()
    let caret = field.querySelector('.search__caret').getBoundingClientRect()
    let space = Math.min(box.width / 4, caret.height * 2)

    // Запас с обеих сторон, чтобы было видно соседние символы
    if(caret.left < box.left + space) field.scrollLeft -= box.left + space - caret.left
    else if(caret.left > box.right - space) field.scrollLeft += caret.left - box.right + space
}

/**
 * Позиция в тексте, ближайшая по горизонтали к точке x
 */
function locate(field, x){
    let range    = document.createRange()
    let best     = 0
    let distance = Infinity
    let passed   = 0

    ;[field.firstChild, field.lastChild].forEach(node=>{
        for(let i = 0; i < node.length; i++){
            range.setStart(node, i)
            range.setEnd(node, i + 1)

            let rect = range.getBoundingClientRect()

            // нулевая ширина — вторая половина эмодзи
            if(!rect.width) continue

            ;[rect.left, rect.right].forEach((edge, side)=>{
                if(Math.abs(edge - x) < distance){
                    distance = Math.abs(edge - x)
                    best     = passed + i + side
                }
            })
        }

        passed += node.length
    })

    return best
}

/**
 * Показать набранный текст или подсказку. При системном вводе текст показывает само поле
 * @param {jQuery} html - окно
 * @param {string} [value]
 * @param {Keyboard} [keyboard] - откуда взять позицию курсора
 */
function text(html, value, keyboard){
    let field = html.find('.search__input')

    if(!field.length) return

    // В пустом поле двигать нечего, фокус на него не встаёт
    field.toggleClass('filled selector', Boolean(value))

    if(value) draw(field[0], value.replace(/\s/g,'\u00a0'), keyboard.caret())
    else draw(field[0], Lang.translate('search_input') + '...', 0)
}

/**
 * Сдвинуть курсор, если фокус на тексте
 * @param {Keyboard} keyboard
 * @param {number} direction - -1 влево, 1 вправо
 * @return {boolean} false — фокус не на тексте или курсор уже на краю
 */
function step(keyboard, direction){
    let focused = Navigator.getFocusedElement()

    return Boolean(focused && focused.classList.contains('search__input') && keyboard.stepCaret(direction))
}

/**
 * Стереть символ, пока фокус в строке. На пустой текст фокус не встаёт, поэтому после последнего символа
 * возвращаем его на клавиатуру
 * @param {jQuery} html - окно
 * @param {Keyboard} keyboard
 */
function erase(html, keyboard){
    let field = html.find('.search__input')

    if(!field.hasClass('filled')) return

    keyboard.erase()

    if(!field.hasClass('filled')) keyboard.toggle()
}

/**
 * Перевести фокус с клавиатуры в строку: на текст или кнопку голоса, что ближе.
 * На тексте «Влево» и «Вправо» двигают курсор, с края ведут на соседнюю кнопку. «Вниз» и OK возвращают на клавиатуру
 * @param {jQuery} html - окно
 * @param {Keyboard} keyboard
 */
function toggle(html, keyboard){
    if(keyboard.system()) return

    let bar   = html.find('.search__bar')
    let items = bar.find('.selector').toArray()

    if(!items.length) return

    let key    = Navigator.getFocusedElement().getBoundingClientRect()
    let target = items[nearest(items.map(elem=>elem.getBoundingClientRect()), key.left + key.width / 2)]

    let side = (direction, name)=>{
        if(!step(keyboard, direction) && Navigator.canmove(name)) Navigator.move(name)
    }

    Controller.add('keyboard_bar',{
        toggle: ()=>{
            Controller.collectionSet(bar)
            Controller.collectionFocus(target, bar)
        },
        update: ()=>{},
        left: ()=>{
            side(-1, 'left')
        },
        right: ()=>{
            side(1, 'right')
        },
        down: ()=>{
            keyboard.toggle()
        },
        // STOP на пульте
        stop: ()=>{
            erase(html, keyboard)
        },
        back: ()=>{
            keyboard.listener.send('back')
        }
    })

    Controller.toggle('keyboard_bar')
}

export default {
    create,
    text,
    step,
    erase,
    toggle
}
