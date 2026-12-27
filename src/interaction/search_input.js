import Template from './template'
import Keyboard from './keyboard/keyboard'
import Bar from './keyboard/bar'

/**
 * Отображает полноэкранный ввод текста с виртуальной клавиатурой
 * @param {object} [params] - параметры
 * @param {string} [params.input] - начальный текст
 * @param {function} params.onSearch - вызывается при подтверждении ввода
 * @param {function} params.onBack - вызывается при отмене ввода
 * @return {void}
 */
function SearchInput(params = {}){
    let search = Template.get('search_box')
    let input  = ''

    function destroy(){
        $('body').toggleClass('ambience--enable',false)

        keyboard.destroy()

        search.remove()

        search = null
    }

    function back(){
        destroy()

        params.onBack()
    }

    function enter(){
        destroy()

        params.onSearch(input)
    }

    function change(text){
        input = text

        Bar.text(search, input, keyboard)
    }

    $('body').append(search)
    $('body').toggleClass('ambience--enable',true)

    let keyboard = new Keyboard({
        layout: 'clarify'
    })

    keyboard.create()

    Bar.create(search, keyboard)
    
    keyboard.listener.follow('change',(event)=>{
        change(event.value)
    })

    keyboard.listener.follow('focus',(event)=>{
        search.toggleClass('search-box--focus', true)
    })

    keyboard.listener.follow('blur',(event)=>{
        search.toggleClass('search-box--focus', false)
    })

    keyboard.listener.follow('up',()=>Bar.toggle(search, keyboard))

    keyboard.listener.follow('back',back)

    keyboard.listener.follow('enter',enter)

    keyboard.value(params.input)

    change(params.input)

    keyboard.toggle()
}

export default SearchInput