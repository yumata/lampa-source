import Subscribe from '../../utils/subscribe'
import Controller from '../../core/controller'
import SearchHistory from '../../core/account/search_history'
import Lang from '../../core/lang'
import Select from '../select'
import Display from '../keyboard/display'
import {nearest} from '../keyboard/navigation'

// Сколько последних запросов помещается в строку и сколько показывать в списке
let IN_LINE = 2
let IN_LIST = 50

/**
 * История поиска в строке ввода: пара последних запросов и кнопка полного списка
 * @param {object} params
 * @param {jQuery} [params.bar] - вся строка ввода, если её кнопки участвуют в навигации вместе с запросами
 * @param {function} params.step - сдвинуть курсор в тексте, возвращает false, если двигать нечего
 * @param {function} params.erase - стереть символ в тексте
 */
function History(params){
    let html = $('<div class="search-history"></div>'),
        line = params.bar || html,
        last,
        stale = false // список изменился, а кнопки ещё старые

    this.listener = Subscribe()

    // Список обновился с другого устройства. Кнопки под фокусом не трогаем, перерисуем при следующем переходе
    let onChange = ()=>{
        stale = true

        if(['search_history', 'select'].indexOf(Controller.enabled().name) == -1) this.draw()
    }

    this.create = function(){
        this.draw()

        SearchHistory.listener.follow('change', onChange)

        SearchHistory.refresh()
    }

    this.recent = function(count){
        return SearchHistory.get().slice(-count).reverse()
    }

    this.draw = function(){
        last  = false
        stale = false

        html.empty()

        if(!this.any()) return

        this.recent(IN_LINE).forEach(value=>{
            let key = $('<div class="search-history-key selector"></div>').text(value)

            key.on('hover:enter',()=>{
                this.listener.send('enter', {value})
            }).on('hover:long',()=>{
                this.remove(value)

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
        Select.show({
            title: Lang.translate('search_recent'),
            items: this.recent(IN_LIST).map(value=>{
                return {
                    title: value.replace(/&/g,'&amp;').replace(/</g,'&lt;'),
                    value
                }
            }),
            onSelect: (item)=>{
                this.back()

                this.listener.send('enter', {value: item.value})
            },
            onLong: (item, elem)=>{
                this.remove(item.value)

                $(elem).css({opacity: 0.4})
            },
            onBack: ()=>{
                this.back()
            }
        })
    }

    /**
     * Вернуть фокус в строку, а если в ней ничего не осталось — отдать дальше
     */
    this.back = function(){
        if(stale) this.draw()

        if(this.available()) this.toggle()
        else this.listener.send('down')
    }

    this.remove = function(value){
        SearchHistory.remove(value)
    }

    this.add = function(value){
        SearchHistory.add(value)
    }

    /**
     * @param {number} [x] - встать на кнопку, ближайшую по горизонтали к этой точке
     */
    this.toggle = function(x){
        if(stale) this.draw()

        Controller.add('search_history',{
            toggle: ()=>{
                // Запросы на узком экране скрыты, поэтому берём только видимое
                let buttons = line.find('.selector').toArray().filter(elem=>elem.offsetParent !== null)

                if(typeof x == 'number') last = buttons[nearest(buttons.map(elem=>elem.getBoundingClientRect()), x)]
                else if(!last) last = html.find('.selector').toArray().filter(elem=>elem.offsetParent !== null)[0] || buttons[0]

                x = false

                Controller.collectionSet(line, false, true)
                Controller.collectionFocus(last, line)
            },
            update: ()=>{},
            up: ()=>{
                this.listener.send('up')
            },
            down: ()=>{
                this.listener.send('down')
            },
            right: ()=>{
                if(!params.step(1)) Navigator.move('right')
            },
            left: ()=>{
                if(params.step(-1)) return

                if(Navigator.canmove('left')) Navigator.move('left')
                else this.listener.send('left')
            },
            // STOP на пульте
            stop: ()=>{
                params.erase()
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
        return SearchHistory.get().length > 0
    }

    /**
     * Есть ли в строке хоть одна кнопка
     * @return {boolean}
     */
    this.available = function(){
        return line.find('.selector').length > 0
    }

    this.render = function(){
        return html
    }

    this.destroy = function(){
        SearchHistory.listener.remove('change', onChange)

        html.remove()

        this.listener.destroy()

        last = null
    }
}

export default History
