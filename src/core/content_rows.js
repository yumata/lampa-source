import Arrays from '../utils/arrays'
import Settings from '../interaction/settings/api'
import Storage from '../core/storage/storage'
import Lang from '../core/lang'
import Modal from '../interaction/modal'
import Controller from '../core/controller'
import Noty from '../interaction/noty'
import Permit from '../core/account/permit'
import Order from './content_rows_order'

let rows = []
let component = 'content_rows'

// Main screen row order, per account profile on this device: {profile: {order, hidden}}
let order_key = 'content_rows_main_order'
// Rows of the last main screen in their default order, for the editor
let known_key = 'content_rows_main_known'
let order_changed = false

function init(){
    Settings.addComponent({
        component,
        after: 'interface',
        icon: `<svg width="39" height="39" viewBox="0 0 39 39" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="1.5" y="12.3496" width="35.501" height="13.8008" rx="4.5" stroke="white" stroke-width="3"/>
            <rect x="6.82227" width="25.3564" height="3.87305" rx="1.93652" fill="white"/>
            <rect x="6.82227" y="34.6274" width="25.3564" height="3.87305" rx="1.93652" fill="white"/>
        </svg>`,
        name: Lang.translate('title_channels'),
    })

    Lampa.Settings.listener.follow('open', (e) => {
        if (e.name == 'main') settings()
    })

    // Rebuild the main screen with the new order once the settings are closed
    Lampa.Settings.listener.follow('close', () => {
        if (!order_changed) return

        order_changed = false

        let active = Lampa.Activity.active()

        if (active && active.component == 'main') Lampa.Activity.refresh()
    })
}

function settings(){
    Settings.removeParams(component)

    Settings.addParam({
        component,
        param: {
            name: 'content_rows_main_order_edit',
            type: 'button'
        },
        field: {
            name: Lang.translate('content_rows_order')
        },
        onChange: editor
    })

    rows.filter(r => r.name).forEach(row=>{
        let name = component + '_' + (row.name || 'unknown')

        Settings.addParam({
            component,
            param: {
                name: name,
                type: 'trigger',
                default: true
            },
            field: {
                name: row.title || Lang.translate('extensions_no_name'),
            }
        })
    })
}

/**
 * Profile the main screen order belongs to: the account profile, or `default` without an account
 */
function profile(){
    let id = Permit.access && Permit.profile.id

    return id ? 'profile_' + id : 'default'
}

function orderStore(){
    let all = Storage.get(order_key, '{}')

    return all && typeof all == 'object' && !Arrays.isArray(all) ? all : {}
}

function orderSettings(key){
    let value = orderStore()[key]

    return value && typeof value == 'object' ? value : {}
}

function knownRows(){
    let known = Storage.get(known_key, '[]')

    return Arrays.isArray(known) ? known : []
}

/**
 * Applies the user's order to the main screen and remembers its rows for the editor
 */
function applyOrder(calls){
    let found = Order.rowsOf(calls)

    if(found.length && JSON.stringify(found) !== JSON.stringify(knownRows())) Storage.set(known_key, found)

    Order.arrange(calls, orderSettings(profile()))
}

const icon_up = `<svg width="22" height="14" viewBox="0 0 22 14" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 12L11 3L20 12" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
</svg>`

const icon_down = `<svg width="22" height="14" viewBox="0 0 22 14" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 2L11 11L20 2" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
</svg>`

const icon_toggle = `<svg width="26" height="26" viewBox="0 0 26 26" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="1.89111" y="1.78369" width="21.793" height="21.793" rx="3.5" stroke="currentColor" stroke-width="3"/>
    <path d="M7.44873 12.9658L10.8179 16.3349L18.1269 9.02588" stroke="currentColor" stroke-width="3" class="dot" opacity="0" stroke-linecap="round"/>
</svg>`

/**
 * Editor of the main screen order, like the menu editor: up, down and show/hide for every row
 */
function editor(){
    let known = knownRows()

    if(!known.length) return Noty.show(Lang.translate('content_rows_order_empty'))

    let key     = profile()
    let current = orderSettings(key)
    let titles  = {}
    let hidden  = (current.hidden || []).slice()
    let list    = $('<div class="menu-edit-list"></div>')

    known.forEach(row=>titles[row.name] = row.title)

    Order.orderNames(known.map(row=>row.name), current.order).forEach(name=>{
        let item = $(`<div class="menu-edit-list__item">
            <div class="menu-edit-list__title" style="padding-left: 0.5em"></div>
            <div class="menu-edit-list__move move-up selector">${icon_up}</div>
            <div class="menu-edit-list__move move-down selector">${icon_down}</div>
            <div class="menu-edit-list__toggle toggle selector">${icon_toggle}</div>
        </div>`)

        let paint = ()=>{
            let off = hidden.indexOf(name) >= 0

            item.find('.dot').attr('opacity', off ? 0 : 1)
            item.css('opacity', off ? 0.5 : 1)
        }

        item.attr('data-row', name)
        item.find('.menu-edit-list__title').text(titles[name] || name)

        item.find('.move-up').on('hover:enter', ()=>{
            let prev = item.prev()

            if(prev.length) item.insertBefore(prev)
        })

        item.find('.move-down').on('hover:enter', ()=>{
            let next = item.next()

            if(next.length) item.insertAfter(next)
        })

        item.find('.toggle').on('hover:enter', ()=>{
            let i = hidden.indexOf(name)

            if(i >= 0) hidden.splice(i, 1)
            else hidden.push(name)

            paint()
        })

        paint()

        list.append(item)
    })

    Modal.open({
        title: Lang.translate('content_rows_order'),
        html: list,
        size: 'small',
        scroll_to_center: true,
        onBack: ()=>{
            let edited = []

            list.find('.menu-edit-list__item').each(function(){
                edited.push($(this).attr('data-row'))
            })

            let next = Order.merge(current, edited, hidden.filter(name=>edited.indexOf(name) >= 0))
            let prev = {order: current.order || [], hidden: current.hidden || []}

            Modal.close()

            if(JSON.stringify(next) !== JSON.stringify(prev)){
                let all = orderStore()

                all[key] = next

                Storage.set(order_key, all)

                order_changed = true

                Noty.show(Lang.translate('content_rows_order_saved'))
            }

            Controller.toggle('settings_component')
        }
    })
}

function add(row){
    if(typeof row == 'object' && typeof row.call == 'function'){
        if(rows.indexOf(row) == -1){
            rows.push(row)

            if(!row.name || !row.title){
                console.warn('Content row must have name and title', row)
            }
        }
    }
    else {
        console.warn('Content row must be an object with a call function', row)
    }
}

function remove(row){
    let index = rows.indexOf(row)

    if(index > -1){
        rows.splice(index, 1)
    }
}

function call(screen, params, calls){
    let stop = ['genres', 'keywords']

    if(stop.find(a=>params[a])) return

    rows.filter(row=>{
        return row.screen ? (Arrays.isArray(row.screen) ? row.screen.indexOf(screen) >= 0 : row.screen == screen) : false
    }).filter(row=>{
        return Storage.get(component + '_' + (row.name || 'unknown'), 'true')
    }).forEach((row)=>{
        let result = row.call(params, screen)

        if(Arrays.isArray(result)){
            result.forEach((callback, i)=>{
                if(typeof callback == 'function'){
                    Arrays.insert(calls, (row.index || 0) + i, tag(callback, row))
                }
                else if(Arrays.isObject(callback)){
                    Arrays.insert(calls, (row.index || 0) + i, tag(callback, row))
                }
            })
        }
        else if(Arrays.isObject(result)){
            Arrays.insert(calls, row.index || 0, tag(result, row))
        }
        else if(typeof result == 'function'){
            Arrays.insert(calls, row.index || 0, tag(result, row))
        }
    })

    if(screen == 'main'){
        try{
            applyOrder(calls)
        }
        catch(e){
            console.error('ContentRows', 'order error:', e.message)
        }
    }
}

/**
 * Marks a line of the screen with the name of its row, so the user can reorder rows
 */
function tag(item, row){
    if(row.name && item && !item.row_name){
        item.row_name  = row.name
        item.row_title = row.title || row.name
    }

    return item
}

/**
 * Names a row of a source, so the user can reorder it on the screen
 * @param {string} name - unique row name
 * @param {string} title - title shown in the editor
 * @param {function} call - row loader
 * @returns {function}
 */
function named(name, title, call){
    if(call){
        call.row_name  = name
        call.row_title = title
    }

    return call
}

export default {
    init,
    add,
    remove,
    call,
    named
}
