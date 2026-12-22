import Lang from '../../core/lang'
import Layers from './layers'

// Значки рисуются цветом текста, поэтому на светлой клавише в фокусе они темнеют вместе с подписью
let icons = {
    mic: '<svg viewBox="0 0 24 31" fill="none"><rect x="5" width="14" height="23" rx="7" fill="currentColor"/><path d="M3.39272 18.4429C3.08504 17.6737 2.21209 17.2996 1.44291 17.6073C0.673739 17.915 0.299615 18.7879 0.607285 19.5571L3.39272 18.4429ZM23.3927 19.5571C23.7004 18.7879 23.3263 17.915 22.5571 17.6073C21.7879 17.2996 20.915 17.6737 20.6073 18.4429L23.3927 19.5571ZM0.607285 19.5571C2.85606 25.179 7.44515 27.5 12 27.5V24.5C8.55485 24.5 5.14394 22.821 3.39272 18.4429L0.607285 19.5571ZM12 27.5C16.5549 27.5 21.1439 25.179 23.3927 19.5571L20.6073 18.4429C18.8561 22.821 15.4451 24.5 12 24.5V27.5Z" fill="currentColor"/><rect x="10" y="25" width="4" height="6" rx="2" fill="currentColor"/></svg>',
    erase: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5H20.5C21.3 5 22 5.7 22 6.5V17.5C22 18.3 21.3 19 20.5 19H8L2 12L8 5ZM11.5 9L17 15M17 9L11.5 15"/></svg>',
    find: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="10" cy="10" r="6.8"/><path d="M15.2 15.2L21.5 21.5"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3 5H21M3 12H15M3 19H19"/></svg>',
    enter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5L9.5 18L20 6.5"/></svg>',
    shift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3L21 12.5H16V20H8V12.5H3L12 3Z"/></svg>'
}

function label(icon, name){
    return icons[icon] + '<b>' + Lang.translate(name) + '</b>'
}

/**
 * Подписи функциональных клавиш
 * @param {object} [params]
 * @param {string} [params.lang] - подпись кнопки языка
 * @param {string} [params.order] - подпись кнопки порядка букв
 * @return {object}
 */
function labels(params = {}){
    return {
        '{MIC}': label('mic', 'keyboard_voice'),
        '{BKSP}': label('erase', 'keyboard_erase'),
        '{SEARCH}': label('find', 'keyboard_find'),
        '{ENTER}': label('enter', 'ready'),
        '{SPACE}': Lang.translate('keyboard_space'),
        '{SHIFT}': icons.shift,
        '{ABC}': 'Aa',
        '{SIM}': '?!&amp;',
        '{LANG}': params.lang || '',
        '{ORDER}': params.order || ''
    }
}

/**
 * Разложить клавиши по сетке: широким клавишам — класс с числом колонок.
 * Вызывать после каждой отрисовки слоя, SimpleKeyboard создаёт клавиши заново
 * @param {jQuery} keyboard - контейнер .simple-keyboard
 */
function grid(keyboard){
    let rows = keyboard.find('.hg-row').toArray().map(row=>$(row).find('.hg-button').toArray())
    let keys = rows.map(row=>row.map(key=>key.getAttribute('data-skbtn')))

    // Число колонок задаёт первый ряд
    let columns = keys.length ? Layers.spans(keys[0]).reduce((sum, span)=>sum + span, 0) : 0

    rows.forEach((row, index)=>{
        Layers.spans(keys[index], columns).forEach((span, i)=>{
            if(span > 1) row[i].classList.add('hg-span-' + span)
        })
    })
}

export default {
    icons,
    labels,
    grid
}
