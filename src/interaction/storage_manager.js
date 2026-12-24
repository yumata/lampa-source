import Controller from '../core/controller'
import Modal from './modal'
import Utils from '../utils/utils'
import Select from './select'
import Lang from '../core/lang'
import Storage from '../core/storage/storage'

let html
let controll
let active = {}

/**
 * Открыть менеджер хранилища
 * @param {object} [params] - параметры
 * @param {function} [params.onBack] - вызывается при выходе из менеджера
 * @returns {void}
 */
function open(params = {}){
    active = params

    controll = Controller.enabled().name

    html = $('<div class="data-table"></div>')

    let head = $(`<div class="data-table__head">
        <div class="data-table__key">${Lang.translate('storage_key')}</div>
        <div class="data-table__value">${Lang.translate('storage_value')}</div>
    </div>`)

    let keys = Storage.keys()
    let hide = ['parental_', 'vast_', 'account_']

    if(window.lampa_settings.hide_important_params){
        keys = keys.filter(key=>{
            return !hide.find(h=>key.indexOf(h) == 0)
        })
    }

    keys.sort((a, b) =>a.localeCompare(b))

    keys.forEach((key)=>{
        let value = Utils.shortText(Storage.value(key), 50)

        // Не показывать метки времени
        if(parseInt(value) > 0 && (value + '').length == 13) return

        let line = $(`<div class="data-table__row selector">
            <div class="data-table__key"></div>
            <div class="data-table__value"></div>
        </div>`)

        // Данные могут содержать разметку, поэтому выводим их только как текст
        line.find('.data-table__key').text(key)
        line.find('.data-table__value').text(value)

        line.on('hover:enter', () => {
            Select.show({
                title: key,
                items: [
                    {
                        title: Lang.translate('settings_remove'),
                        action: 'delete',
                    }
                ],
                onSelect: (selected) => {
                    if(selected.action == 'delete'){
                        // Фокус заранее переводим на соседнюю строку, иначе после удаления он прыгнет в начало списка
                        let near = line.next()[0] || line.prev()[0]

                        if(near) Controller.collectionFocus(near, html)

                        Storage.erase(key)
                        line.remove()
                    }

                    Controller.toggle('modal')
                },
                onBack: ()=>{
                    Controller.toggle('modal')
                }
            })
        })

        html.append(line)
    })

    Modal.open({
        title: 'StorageManager',
        size: 'large',
        html: $('<div></div>'),
        scroll: {nopadding: true},
        onBack: close
    })

    // Шапка стоит над прокруткой и всегда видна, update() пересчитывает высоту списка с её учётом
    Modal.render().find('.modal__body').before(head)

    Modal.update(html)
}

function close(){
    html.remove()

    Modal.close()

    if(active.onBack) active.onBack()
    else Controller.toggle(controll)

    active = {}
}

export default {
    close,
    open
}