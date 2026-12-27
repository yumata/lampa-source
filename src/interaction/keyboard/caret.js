/**
 * Позиция курсора в тексте — число символов слева от него.
 * Эмодзи занимают в строке два символа, встать между ними нельзя
 */

function pair(text, position){
    return /[\uD800-\uDBFF]/.test(text.charAt(position)) && /[\uDC00-\uDFFF]/.test(text.charAt(position + 1))
}

/**
 * Соседняя позиция
 * @param {string} text
 * @param {number} position
 * @param {number} direction - -1 влево, 1 вправо
 * @return {number} та же позиция, если идти некуда
 */
function step(text, position, direction){
    if(direction < 0) return Math.max(0, position - (pair(text, position - 2) ? 2 : 1))

    return Math.min(text.length, position + (pair(text, position) ? 2 : 1))
}

/**
 * Стереть символ слева от курсора
 * @return {{value:string, position:number}}
 */
function erase(text, position){
    let from = step(text, position, -1)

    return {value: text.slice(0, from) + text.slice(position), position: from}
}

/**
 * Вставить текст на место курсора
 * @return {{value:string, position:number}}
 */
function insert(text, position, add){
    return {value: text.slice(0, position) + add + text.slice(position), position: position + add.length}
}

export default {
    step,
    erase,
    insert
}
