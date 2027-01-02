import Template from '../template'
import Utils from '../../utils/utils'
import Lang from '../../core/lang'
import AerialEntries from './aerial_entries'

class Aerial{
    constructor(params){
        this.params   = params
        this.base     = Utils.rewriteIfHTTPS('http://a1.mzstatic.com/us/r1000/000/Features/atv/AutumnResources/videos/')
        this.language = Lang.selected(['ru']) ? 'ru' : 'en'
        this.visible  = false
        this.opacity  = 0

        this.transition_time = 4000
        this.transition_timeout
    }

    create(){
        this.html = Template.get('screensaver')

        this.preload = $('<div class="screensaver__preload"></div>')

        this.video = $('<video class="screensaver__video" muted="" preload=""></video>')[0]

        this.overlay = $('<div class="screensaver__video-overlay"></div>')

        this.video.addEventListener('timeupdate', ()=>{
            if(this.video.duration){
                let time = this.video.currentTime
                let visible = time > 0 && time < this.video.duration - 5

                this.updateTagline(time)

                if(visible !== this.visible){
                    this.visible = visible

                    this.info.toggleClass('visible', visible)

                    if(this.visible) this.fadeVideoOut(this.transition_time)
                    else this.fadeVideoIn(this.transition_time)
                }

                if(time == this.video.duration && !this.wait_load){
                    this.wait_load = true
                    this.select()
                    this.play()
                }
            }
        })

        this.info = $(`<div class="screensaver__title">
            <div class="screensaver__title-name"></div>
            <div class="screensaver__title-tagline"></div>
        </div>`)

        this.title = this.info.find('.screensaver__title-name')
        this.tagline = this.info.find('.screensaver__title-tagline')

        this.html.prepend(this.preload)
        this.html.prepend(this.overlay)
        this.html.prepend(this.video)

        this.html.find('.screensaver__slides').remove()
        this.html.find('.screensaver__gradient').after(this.info)

        this.time = Utils.time(this.html)
        this.time.tik()

        this.select()
        this.play()
    }

    select(){
        this.object = AerialEntries[Math.floor(Math.random() * AerialEntries.length)]
        this.title.text(this.object.name[this.language])
        this.updateTagline(0)
    }

    updateTagline(time){
        let points = this.object.pointsOfInterest
        let start = 0
        for(let key in points){
            let second = parseInt(key, 10)
            if(second <= time && second > start) start = second
        }

        let text = points[start][this.language]
        if(this.caption !== text){
            this.caption = text
            this.tagline.text(text)
        }
    }

    fadeVideoIn(time) {
        if (time > 0) {
            this.transition_timeout = setTimeout(this.fadeVideoIn.bind(this), 16, time - 16)
        }

        this.opacity = 1 - (time / this.transition_time)

        this.overlay[0].style.opacity = this.opacity
    }

    fadeVideoOut(time) {
        if (time > 0) {
            this.transition_timeout = setTimeout(this.fadeVideoOut.bind(this), 16, time - 16)
        }

        this.opacity = time / this.transition_time

        this.overlay[0].style.opacity = this.opacity
    }

    play(){
        this.video.src = this.base + this.object.file
        this.video.load()

        let playPromise

        try{
            playPromise = this.video.play()
        }
        catch(e){ }

        let startPlay = ()=>{
            console.log('Screesaver','playing')

            this.preload.remove()

            this.wait_load = false
        }

        if (playPromise !== undefined) {
            playPromise.then(()=>startPlay())
            .catch((e)=>{
                console.log('Player','play promise error:', e.message)
            })
        }
        else startPlay()
    }

    render(){
        return this.html
    }

    destroy(){
        this.html.remove()
        clearTimeout(this.transition_timeout)
    }
}

export default Aerial