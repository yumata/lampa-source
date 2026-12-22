/**
 * Раскладки клавиатуры.
 *
 * Клавиши стоят по сетке: обычная занимает одну колонку, широкие — столько, сколько указано в SPANS,
 * {SPACE} забирает остаток ряда. Число колонок задаёт первый ряд раскладки: 12 обычно, 17 в поиске.
 * Остальные ряды должны давать столько же, иначе клавиши не встанут друг под другом.
 *
 * Имя слоя: код языка ('default' — русский), '-abc' — буквы по алфавиту, '-shift' — заглавные
 * (создаётся на лету), 'sim' — символы.
 */
let SPANS = {
    '{MIC}': 2,
    '{BKSP}': 2,
    '{ENTER}': 2,
    '{SEARCH}': 2
}

let http = window.location.protocol == 'https:' ? 'https://' : 'http://'

SPANS[http] = 2

let digits = '1 2 3 4 5 6 7 8 9 0 - :'

let letters = {
    'default': [
        'й ц у к е н г ш щ з х ъ',
        'ф ы в а п р о л д ж э ё',
        'я ч с м и т ь б ю . , !'
    ],
    'default-abc': [
        'а б в г д е ё ж з и й к',
        'л м н о п р с т у ф х ц',
        'ч ш щ ъ ы ь э ю я . , !'
    ],
    'uk': [
        'й ц у к е н г ш щ з х ї',
        'ф і в а п р о л д ж є ґ',
        'я ч с м и т ь б ю . , \''
    ],
    'uk-abc': [
        'а б в г ґ д е є ж з и і',
        'ї й к л м н о п р с т у',
        'ф х ц ч ш щ ь ю я . , \''
    ],
    'en': [
        'q w e r t y u i o p ( )',
        'a s d f g h j k l \' " ?',
        'z x c v b n m . , ! & /'
    ],
    'en-abc': [
        'a b c d e f g h i j k l',
        'm n o p q r s t u v w x',
        'y z . , ! ? \' " & ( ) /'
    ],
    'he': [
        'ק ר א ט ו ן ם פ \' " ( )',
        'ש ד ג כ ע י ח ל ך ף ? !',
        'ז ס ב ה נ מ צ ת ץ . , &'
    ],
    'he-abc': [
        'א ב ג ד ה ו ז ח ט י כ ך',
        'ל מ ם נ ן ס ע פ ף צ ץ ק',
        'ר ש ת . , ! ? \' " & ( )'
    ]
}

/**
 * Собрать все языковые слои: цифры, буквы и нижний ряд
 * @param {string} bottom - нижний ряд
 * @param {function} [change] - изменить ряды букв
 * @return {object}
 */
function build(bottom, change){
    let layout = {}

    for(let name in letters){
        layout[name] = [digits].concat(change ? change(letters[name]) : letters[name], bottom)
    }

    return layout
}

// Поиск: три ряда, чтобы под клавиатурой были видны карточки. Слева 12 колонок букв, справа цифры.
// Пробел и «Стереть» рядом, пробел — под буквами, а не под цифрами
let search = {
    'default': ['й ц у к е н г ш щ з х ъ', 'ф ы в а п р о л д ж э ё', 'я ч с м и т ь б ю'],
    'default-abc': ['а б в г д е ё ж з и й к', 'л м н о п р с т у ф х ц', 'ч ш щ ъ ы ь э ю я'],
    'uk': ['й ц у к е н г ш щ з х ї', 'ф і в а п р о л д ж є ґ', 'я ч с м и т ь б ю'],
    'uk-abc': ['а б в г ґ д е є ж з и і', 'ї й к л м н о п р с т у', 'ф х ц ч ш щ ь ю я'],
    'en': ['q w e r t y u i o p - :', 'a s d f g h j k l \' & !', 'z x c v b n m , .'],
    'en-abc': ['a b c d e f g h i j k l', 'm n o p q r s t u v w x', 'y z , . - : \' & !'],
    'he': ['ק ר א ט ו ן ם פ - : \' &', 'ש ד ג כ ע י ח ל ך ף , .', 'ז ס ב ה נ מ צ ת ץ'],
    'he-abc': ['א ב ג ד ה ו ז ח ט י כ ך', 'ל מ ם נ ן ס ע פ ף צ ץ ק', 'ר ש ת , . - : \' &']
}

for(let name in search){
    let rows = search[name]

    search[name] = [
        rows[0] + ' 1 2 3 4 5',
        rows[1] + ' 6 7 8 9 0',
        '{SHIFT} ' + rows[2] + ' {SPACE} {BKSP} {LANG} {ORDER} {SIM}'
    ]
}

search.sim = [
    '! ? . , : ; - _ \' " ( ) 1 2 3 4 5',
    '& @ # $ % * + = / \\ [ ] 6 7 8 9 0',
    '« » № ~ ^ < > | € £ {SPACE} {BKSP} { } {ABC}'
]

let layers = {
    search: search,
    clarify: build('{LANG} {ORDER} {SPACE} {BKSP} {SEARCH}'),
    // Адреса и пароли: вместо «!» и апострофа — косая черта, остальные знаки в слое символов
    default: build('{SIM} {SHIFT} {LANG} {ORDER} ' + http + ' {SPACE} {BKSP} {ENTER}', (rows)=>{
        return rows.map(row=>row.replace(/ [!']$/, ' /'))
    }),
    nums: {
        'default': [
            '0 1 2 3 4 {BKSP}',
            '5 6 7 8 9 {ENTER}',
        ]
    }
}

layers.default.sim = [
    digits,
    '! @ # $ % ^ & * ( ) [ ]',
    '_ = + \\ | / { } < > ~ `',
    '; \' " , . ? № « » € £ °',
    '{ABC} ' + http + ' {SPACE} {BKSP} {ENTER}'
]

/**
 * Сколько колонок занимает каждая клавиша ряда
 * @param {Array<string>} row - клавиши ряда
 * @param {number} [columns=12] - число колонок в сетке
 * @return {Array<number>}
 */
function spans(row, columns = 12){
    let sizes = row.map(key=>SPANS[key] || 1)
    let space = row.indexOf('{SPACE}')

    if(space >= 0){
        let used = sizes.reduce((sum, size)=>sum + size, 0) - 1

        sizes[space] = Math.max(1, columns - used)
    }

    return sizes
}

/**
 * Разобрать имя слоя
 * @param {string} name
 * @return {{code:string, abc:boolean, shift:boolean}}
 */
function parse(name){
    let parts = name.split('-')

    return {
        code: parts[0],
        abc: parts.indexOf('abc') > 0,
        shift: parts.indexOf('shift') > 0
    }
}

/**
 * Имя слоя. Если у языка нет алфавитного слоя (раскладка плагина), берётся обычный
 * @param {object} layout - раскладка
 * @param {string} code - код языка
 * @param {boolean} abc - буквы по алфавиту
 * @param {boolean} [shift] - заглавные
 * @return {string}
 */
function name(layout, code, abc, shift){
    return code + (abc && layout[code + '-abc'] ? '-abc' : '') + (shift ? '-shift' : '')
}

/**
 * Слой с заглавными буквами. Многосимвольные клавиши ({SPACE}, http://) не меняются
 * @param {Array<string>} rows
 * @return {Array<string>}
 */
function upper(rows){
    return rows.map(row=>row.split(' ').map(key=>key.length == 1 ? key.toUpperCase() : key).join(' '))
}

/**
 * Подпись кнопки порядка букв: первые три буквы слоя, на который она переключит (АБВ, ЙЦУ, QWE)
 * @param {object} layout - раскладка
 * @param {string} layer - имя текущего слоя
 * @return {string}
 */
function orderTitle(layout, layer){
    let now  = parse(layer)
    let rows = layout[name(layout, now.code, !now.abc)] || []

    let first = rows.filter(row=>!/^\d/.test(row))[0] || ''

    return first.split(' ').slice(0, 3).join('').toUpperCase()
}

function add(name, layout){
    layers[name] = layout
}

function addLang(name, code, layout){
    layers[name][code] = layout
}

function get(name){
    return layers[name]
}

export default {
    add,
    addLang,
    get,
    spans,
    parse,
    name,
    upper,
    orderTitle
}
