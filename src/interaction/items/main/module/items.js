import Arrays from '../../../../utils/arrays'
import Layer from '../../../../core/layer'
import Controller from '../../../../core/controller'
import Platform from '../../../../core/platform'

export default {
    onInit: function(){
        this.items      = []
        this.loaded     = []
        this.active     = 0
        this.limit_view = Platform.screen('tv') ? 1 : 6
    },

    onDown: function(){
        this.active++

        this.active = Math.min(this.active, this.items.length - 1)

        this.items[this.active].toggle()
    },

    onUp: function(){
        this.active--
        
        if(this.active < 0){
            this.active = 0

            Controller.toggle('head')
        }
        else{
            this.items[this.active].toggle()
        }
    },

    onAppend: function(item){
        item.use({
            onDown: this.emit.bind(this, 'down'),
            onUp: this.emit.bind(this, 'up'),
            onBack: this.emit.bind(this, 'back'),
            onLeft: this.emit.bind(this, 'left'),
            onActive: ()=>{
                this.active = this.items.indexOf(item)
            },
            onToggle: ()=>{
                this.scroll.update(item.render(true))
            }
        })

        this.fragment.appendChild(item.render(true))

        this.items.push(item)
    },

    onPushLoaded: function(){
        let add = this.loaded.shift()

        if(add && add.length){
            this.fragment = document.createDocumentFragment()

            // Строка собирается сразу после прокрутки: сначала несколько карточек, остальные по кадрам
            if(Platform.screen('tv')) add.forEach(line=>Arrays.extend(line, {params: {items: {portion: 3}}}))

            add.forEach(this.emit.bind(this, 'createAndAppend'))

            this.scroll.append(this.fragment)

            Layer.visible(this.scroll.render(true))
        }
    },

    /**
     * Puts lines between the lines already shown: above the first line of a row named in
     * `after`, or at the end. The focused line stays where it is on the screen.
     */
    onInsertLines: function(data, after){
        if(this.destroyed || !data || !data.length) return

        let index = this.items.findIndex(item=>item.data && after.indexOf(item.data.row_name) >= 0)

        if(index < 0) index = this.items.length

        let reference = this.items[index]
        let start     = this.items.length

        this.fragment = document.createDocumentFragment()

        data.forEach(this.emit.bind(this, 'createAndAppend'))

        let added = this.items.splice(start)

        if(!added.length) return

        this.items.splice.apply(this.items, [index, 0].concat(added))

        let node = reference && reference.render(true)

        if(node && node.parentNode) node.parentNode.insertBefore(this.fragment, node)
        else this.scroll.append(this.fragment)

        if(start && index <= this.active){
            this.active += added.length

            this.scroll.immediate(this.items[this.active].render(true))
        }

        Layer.visible(this.scroll.render(true))
    },

    onResize: function(){
        if(this.items[this.active]) this.scroll.update(this.items[this.active].render(true))
    },

    onCreate: function(){
        this.scroll.onWheel = (step)=>{
            this.emit(step > 0 ? 'down' : 'up')
        }

        this.scroll.onAnimateEnd = ()=>{
            this.emit('pushLoaded')
        }
    },

    onBuild: function(data){
        this.fragment = document.createDocumentFragment()

        data.forEach(this.emit.bind(this, 'createAndAppend'))

        this.scroll.append(this.fragment)

        Layer.visible(this.scroll.render(true))
    },

    onDestroy: function(){
        Arrays.destroy(this.items)
    }
}