import Sources from './sources'
import History from './history'
import Template from '../template'
import Controller from '../../core/controller'
import Keyboard from '../keyboard/keyboard'
import Lang from '../../core/lang'
import Scroll from '../scroll'
import Arrays from '../../utils/arrays'
import Layer from '../../core/layer'
import HeadBackward from '../head/backward'
import Head from '../head/head'
import Subscribe from '../../utils/subscribe'
import Bar from '../keyboard/bar'



let html = Template.elem('div', {class: 'main-search'}),
    search,
    history,
    sources,
    keyboard,
    scroll,
    input = '',
    params = {},
    additional = [],
    listener = Subscribe()

function init(){
    Head.addIcon(Template.string('icon_search'), open).addClass('open--search')
}

function open(use_params = {}){
    params = use_params

    input = use_params.input || ''

    $('body').toggleClass('ambience--enable',true)
    $('body').toggleClass('search--open',true)

    create()
    toggle()

    Layer.update(html)

    listener.send('open')
}

function toggle(){
    Controller.add('search',{
        invisible: true,
        toggle: ()=>{
            keyboard.toggle()
        },
        update: ()=>{},
        back: destroy
    })

    Controller.toggle('search')
}

function scrollTo(element){
    scroll.update(element ? element : search.find('.search__bar'),true)
}

function create(){
    search = Template.get('search')

    scroll = new Scroll({step: 300})

    scroll.height()

    scroll.render().addClass('search')

    scroll.append(HeadBackward(Lang.translate('search')))

    scroll.append(search)

    html.append(scroll.render(true))

    scroll.onScroll = (step)=>{
        Layer.visible(scroll.render(true))
    }

    createKeyboard()

    Bar.create(search, keyboard)

    createHistory()
    createSources()

    keyboard.value(input)
}

function createSources(){
    sources = new Sources({sources: params.sources, additional})

    listener.send('sources',{sources})

    sources.create()

    sources.listener.follow('back',destroy)

    sources.listener.follow('up',()=>{
        // Системное поле ввода сразу открывает клавиатуру телевизора, поэтому сначала — запросы
        if(keyboard.system() && history.any()) history.toggle()
        else keyboard.toggle()

        scrollTo()
    })

    sources.listener.follow('toggle',(e)=>{
        scrollTo(e.element)
    })

    sources.listener.follow('select',(e)=>{
        if(input) history.add(input)

        destroy()
    })

    search.find('.search__sources').append(sources.tabs())
    search.find('.search__results').append(sources.render())
}

function createHistory(){
    history = new History({
        // В той же строке голос и текст, по ним ходят вместе с запросами. У системного поля свой фокус
        bar: keyboard.system() ? false : search.find('.search__bar'),
        step: (direction)=>Bar.step(keyboard, direction),
        erase: ()=>Bar.erase(search, keyboard)
    })

    history.create()

    history.listener.follow('down',()=>{
        if(keyboard.system()) sources.toggle(true)
        else keyboard.toggle()
    })

    history.listener.follow('left',()=>{
        if(keyboard.system()) keyboard.toggle()
    })

    history.listener.follow('enter',(event)=>{
        keyboard.value(event.value)

        sources.search(event.value, true)
    })

    history.listener.follow('back',destroy)

    search.find('.search__history').append(history.render())
}

function createKeyboard(){
    keyboard = new Keyboard({
        layout: 'search'
    })

    keyboard.create()
    
    keyboard.listener.follow('change',(event)=>{
        input = event.value

        Bar.text(search, input, keyboard)

        sources.search(input)
    })

    keyboard.listener.follow('down',()=>{
        sources.toggle(true)
    })

    keyboard.listener.follow('up',()=>{
        if(keyboard.system() || !history.available()) return

        let rect = Navigator.getFocusedElement().getBoundingClientRect()

        history.toggle(rect.left + rect.width / 2)
    })

    keyboard.listener.follow('right',()=>{
        if(keyboard.system() && history.any()) history.toggle()
    })

    keyboard.listener.follow('hover',()=>{
        input.length <= 2 ? sources.cancel() : sources.search(input)
    })

    keyboard.listener.follow('back',destroy)
}

function addSource(source){
    additional.push(source)
}

function removeSource(source){
    Arrays.remove(additional,source)
}

function render(js){
    return js ? html : $(html)
}

function destroy(){
    keyboard.destroy()
    history.destroy()
    sources.destroy()

    search.remove()

    html.empty()

    $('body').toggleClass('ambience--enable',false)
    $('body').toggleClass('search--open',false)

    if(params.onBack) params.onBack()
    else Controller.toggle('content')

    params = {}

    input = ''

    listener.send('close')
}

function close(){
    destroy()
}

export default {
    init,
    listener,
    open,
    render,
    addSource,
    removeSource,
    close
}