import Subscribe from '../../utils/subscribe'
import Controller from '../../core/controller'
import Storage from '../../core/storage/storage'
import Arrays from '../../utils/arrays'
import Lang from '../../core/lang'
import Select from '../select'
import Display from '../keyboard/display'
import {nearest} from '../keyboard/navigation'

// Сколько последних запросов помещается в строку и сколько показывать в списке
let IN_LINE = 2
let IN_LIST = 50

/**
 * История поиска в строке ввода: пара последних запросов и кнопка полного списка
 * @param {object} [params]
 * @param {jQuery} [params.append] - блок, кнопки которого участвуют в навигации по строке
 */
function History(params = {}){
    let html = $('<div class="search-history"></div>'),
        last,
        keys = []

    this.listener = Subscribe()

    this.create = function(){
        keys = Storage.get('search_history','[]')

        this.draw()
    }

    this.recent = function(count){
        return keys.slice(-count).reverse()
    }

    this.draw = function(){
        last = false

        html.empty()

        if(!keys.length) return

        this.recent(IN_LINE).forEach(value=>{
            let key = $('<div class="search-history-key selector"></div>').text(value)

            key.on('hover:enter',()=>{
                this.listener.send('enter', {value})
            }).on('hover:long',()=>{
                this.remove(value)

                this.draw()

                this.back()
            })

            html.append(key)
        })

        html.append($('<div class="search-history-list selector">' + Display.icons.list + '</div>').on('hover:enter', this.list.bind(this)))

        html.find('.selector').on('hover:focus',(e)=>{
            last = e.target
        })
    }

    /**
     * Полный список. Долгое нажатие удаляет запрос
     */
    this.list = function(){
        let changed = false

        Select.show({
            title: Lang.translate('search_recent'),
            items: this.recent(IN_LIST).map(value=>{
                return {
                    title: value.replace(/&/g,'&amp;').replace(/</g,'&lt;'),
                    value
                }
            }),
            onSelect: (item)=>{
                if(changed) this.draw()

                this.back()

                this.listener.send('enter', {value: item.value})
            },
            onLong: (item, elem)=>{
                changed = true

                this.remove(item.value)

                $(elem).css({opacity: 0.4})
            },
            onBack: ()=>{
                if(changed) this.draw()

                this.back()
            }
        })
    }

    /**
     * Вернуть фокус в строку, а если в ней ничего не осталось — отдать дальше
     */
    this.back = function(){
        if(this.available()) this.toggle()
        else this.listener.send('down')
    }

    this.remove = function(value){
        Arrays.remove(keys, value)

        Storage.set('search_history',keys)

        Storage.remove('search_history',value)
    }

    this.add = function(value){
        Arrays.remove(keys, value)

        keys.push(value)

        Storage.set('search_history',keys)
    }

    /**
     * @param {number} [x] - встать на кнопку, ближайшую по горизонтали к этой точке
     */
    this.toggle = function(x){
        Controller.add('search_history',{
            toggle: ()=>{
                // Запросы на узком экране скрыты, поэтому берём только видимое
                let buttons = html.find('.selector').add(params.append ? params.append.find('.selector') : []).toArray().filter(elem=>elem.offsetParent !== null)

                if(typeof x == 'number') last = buttons[nearest(buttons.map(elem=>elem.getBoundingClientRect()), x)]
                else if(!last) last = html.find('.selector').toArray().filter(elem=>elem.offsetParent !== null)[0] || buttons[0]

                x = false

                Controller.collectionSet(html, params.append || false, true)
                Controller.collectionFocus(last, html)
            },
            update: ()=>{},
            up: ()=>{
                this.listener.send('up')
            },
            down: ()=>{
                this.listener.send('down')
            },
            right: ()=>{
                Navigator.move('right')
            },
            left: ()=>{
                if(Navigator.canmove('left')) Navigator.move('left')
                else this.listener.send('left')
            },
            back: ()=>{
                this.listener.send('back')
            }
        })

        Controller.toggle('search_history')
    }

    /**
     * Есть ли сохранённые запросы
     * @return {boolean}
     */
    this.any = function(){
        return keys.length > 0
    }

    /**
     * Есть ли в строке хоть одна кнопка
     * @return {boolean}
     */
    this.available = function(){
        return this.any() || Boolean(params.append && params.append.find('.selector').length)
    }

    this.render = function(){
        return html
    }

    this.destroy = function(){
        html.remove()

        this.listener.destroy()

        keys = []
        last = null
    }
}

export default History
