/**
 * Order of the rows of a screen, chosen by the user.
 *
 * Every row of the main screen has a name: rows from ContentRows get their row name,
 * sources name their own rows with ContentRows.named(). Unnamed rows (genres, keywords,
 * persons) keep their positions.
 */

/**
 * Inserts every name of `reference` that `result` lacks right after the nearest name
 * before it in `reference` that `result` has (or at the start).
 * @param {string[]} result
 * @param {string[]} reference
 * @returns {string[]}
 */
function place(result, reference){
    result = result.slice()

    reference.forEach((name, i)=>{
        if(result.indexOf(name) >= 0) return

        let pos = 0

        for(let j = i - 1; j >= 0; j--){
            let k = result.indexOf(reference[j])

            if(k >= 0){
                pos = k + 1

                break
            }
        }

        result.splice(pos, 0, name)
    })

    return result
}

/**
 * Saved order applied to the rows of a screen. A row the user has not placed yet
 * (a new extension, a row that was empty before) keeps its default neighbour.
 * @param {string[]} defaults - names in the default order
 * @param {string[]} order - saved names
 * @returns {string[]}
 */
function orderNames(defaults, order){
    let known = (order || []).filter((name, i, all)=>defaults.indexOf(name) >= 0 && all.indexOf(name) == i)

    return place(known, defaults)
}

/**
 * Named rows of a screen in their current order, each name once.
 * @param {Array} calls
 * @returns {{name:string, title:string}[]}
 */
function rowsOf(calls){
    let rows = []
    let seen = {}

    calls.forEach(item=>{
        let name = item && item.row_name

        if(!name || seen[name]) return

        seen[name] = true

        rows.push({name, title: String(item.row_title || name)})
    })

    return rows
}

/**
 * Reorders the named rows of `calls` in place and removes the hidden ones.
 * Unnamed rows keep their positions; a row with several lines moves with all of them.
 * @param {Array} calls
 * @param {{order?:string[], hidden?:string[]}} settings
 * @returns {Array}
 */
function arrange(calls, settings = {}){
    let hidden = settings.hidden || []
    let names  = orderNames(rowsOf(calls).map(row=>row.name), settings.order)
    let groups = {}

    calls.forEach(item=>{
        if(item && item.row_name) (groups[item.row_name] = groups[item.row_name] || []).push(item)
    })

    let ordered = []

    names.forEach(name=>{
        if(hidden.indexOf(name) == -1) ordered = ordered.concat(groups[name])
    })

    let result = []

    calls.forEach(item=>{
        if(item && item.row_name){
            if(ordered.length) result.push(ordered.shift())
        }
        else result.push(item)
    })

    calls.length = 0

    result.forEach(item=>calls.push(item))

    return calls
}

/**
 * Settings after the editor: the edited list, plus rows the editor did not show
 * (absent from the last screen) kept next to their old neighbours.
 * @param {{order?:string[], hidden?:string[]}} previous
 * @param {string[]} edited - names in the edited order
 * @param {string[]} off - names turned off in the editor
 * @returns {{order:string[], hidden:string[]}}
 */
function merge(previous = {}, edited, off){
    return {
        order: place(edited, previous.order || []),
        hidden: off.concat((previous.hidden || []).filter(name=>edited.indexOf(name) == -1 && off.indexOf(name) == -1))
    }
}

export default {
    place,
    orderNames,
    rowsOf,
    arrange,
    merge
}
