import {hasSources, collectSources, episodeKey} from '../core/timetable_sources'
import {movieCards, loadMovies} from '../core/timetable_movies'
import Reguest from '../utils/reguest'
import Controller from '../core/controller'
import Scroll from '../interaction/scroll'
import Activity from '../interaction/activity/activity'
import TimeTable from '../core/timetable'
import Favorite from '../core/favorite'
import Utils from '../utils/utils'
import Modal from '../interaction/modal'
import Template from '../interaction/template'
import Empty from '../interaction/empty/empty'
import Account from '../core/account/account'
import Lang from '../core/lang'
import TMDB from '../core/tmdb/tmdb'
import Background from '../interaction/background'

function component(object){
    let scroll  = new Scroll({mask:true,over: true, step: 300})
    let html    = $('<div></div>')
    let body    = $('<div class="timetable"></div>')
    let cards   = Favorite.full().card
    let table   = TimeTable.all()
    let last
    let cards_map = {}
    
    
    const days = new Map()
    const network = new Reguest()
    const known = new Set()
    let unsubscribe, cancel, profile, destroyed = false

    const current = ()=>!destroyed && profile === Account.Permit.profile.id

    function fetchDates(id, done){
        if(!current()) return
        network.timeout(8000)
        network.silent(TMDB.api('movie/'+id+'/release_dates?api_key='+TMDB.key()),
            json=>done(json && json.results), ()=>done(null))
    }

    this.create = function(){
        profile = Account.Permit.profile.id
        if(Account.Permit.sync) cards = Account.Bookmarks.all()
        cards.forEach(card=>{
            if(card.original_name) cards_map[card.id] = card
        })

        const movies = movieCards(Favorite.get({type:'wath'}))
        if(!table.length && !movies.length && !hasSources()) {
            this.empty()
            return this.render()
        }

        const date = new Date()
        for(let i=0;i<30;i++){
            this.append(date)
            date.setDate(date.getDate()+1)
        }
        scroll.minus()
        scroll.append(body)
        html.append(scroll.render())

        cancel = loadMovies(movies,fetchDates,(card,releases)=>{
            if(!current()) return
            releases.forEach(release=>{
                const add = days.get(release.date)
                if(add) add({card,release})
            })
        })

        const dates = Array.from(days.keys())
        unsubscribe = collectSources({from:dates[0],to:dates[dates.length-1]},event=>{
            if(!current()) return
            const key = episodeKey(event)
            if(!key || known.has(key)) return
            const add = days.get(event.episode.air_date)
            if(!add) return
            known.add(key)
            add({card:event.card,episode:event.episode})
        })

        this.activity.loader(false)

        this.activity.toggle()

        return this.render()
    }

    this.episodes = (episodes, next)=>{
        let result = [].concat(episodes)

        if(next && !result.find(e=>e.air_date == next.air_date && e.season_number == next.season_number && e.episode_number == next.episode_number)){
            result.push(next)
        }

        return result
    }

    this.empty = ()=>{
        let empty = new Empty({
            descr: Lang.translate('timetable_empty')
        })

        html.append(empty.render())

        this.start = empty.start.bind(empty)

        this.activity.loader(false)

        this.activity.toggle()
    }

    this.append = function(date){
        let item = $(`
            <div class="timetable__item selector">
                <div class="timetable__inner">
                    <div class="timetable__date"></div>
                    <div class="timetable__body"></div>
                </div>
            </div>
        `)

        let air_date = date.getFullYear() + '-' + ('0' + (date.getMonth()+1)).slice(-2) + '-' + ('0' + date.getDate()).slice(-2)
        let air_epis = []
        let day_week = Utils.parseTime(date.getTime())
        let weeks    = [Lang.translate('week_7'), Lang.translate('week_1'), Lang.translate('week_2'), Lang.translate('week_3'), Lang.translate('week_4'), Lang.translate('week_5'), Lang.translate('week_6')]

        table.forEach(elem=>{
            let episodes = this.episodes(elem.episodes, elem.next)

            episodes.forEach(ep=>{
                let card = cards_map[elem.id]
                
                if(ep.air_date == air_date && card){
                    known.add(episodeKey({card,episode:ep}))
                    air_epis.push({
                        episode: ep,
                        card
                    })
                }
            })
        })

        const title = event=>event.release ? event.card.title || event.card.original_title : event.card.name || event.card.original_name
        function label(release){
            return ['cinema','digital'].filter(type=>release[type]).map(type=>
                Lang.translate('timetable_'+type)+' · '+release[type].join(', ')
            ).join(' / ')
        }

        function draw(){
            const content = item.find('.timetable__body').empty()
            item.toggleClass('timetable__item--any',!!air_epis.length)
            air_epis.slice(0,3).forEach(event=>{
                const name = title(event)
                const row = $('<div></div>').text(name)
                row.prepend($('<span></span>').css('background-color',Utils.stringToHslColor(name,50,50)))
                content.append(row)
            })
            if(air_epis.length > 3) content.append('<div>+'+(air_epis.length-3)+'</div>')
            if(air_epis.length === 1){
                const event = air_epis[0]
                const preview = $('<div class="timetable__preview"><img><div></div></div>')
                preview.find('div').text(event.release ? label(event.release) : event.episode.name || Lang.translate('noname'))
                const path = event.episode && event.episode.still_path || event.card.backdrop_path || event.card.poster_path
                if(path) Utils.imgLoad(preview.find('img'),TMDB.image('t/p/w200/'+path.replace(/^\//,'')),false,()=>preview.find('img').remove())
                else preview.find('img').remove()
                content.prepend(preview)
            }
        }
        days.set(air_date,event=>{
            air_epis.push(event)
            draw()
        })
        draw()

        item.find('.timetable__date').text(day_week.short + ' - ' + weeks[date.getDay()] + '.')

        item.on('hover:focus',function(){
            last = $(this)[0]

            scroll.update($(this))
        }).on('hover:hover',function(){
            last = $(this)[0]

            Navigator.focused(last)
        }).on('hover:enter',function(){
            last = $(this)[0]
            
            let modal = $('<div></div>')

            air_epis.forEach(elem=>{
                let foot = $('<div class="notice__footer"></div>')
                let noty = Template.get('notice_card',{
                    time: Utils.parseTime(air_date).full,
                    title: '',
                    descr: elem.release ? label(elem.release) : Lang.translate('card_new_episode')
                })
                noty.find('.notice__title').text(title(elem))
                if(elem.episode){
                    foot.append('<div>S - <b>'+elem.episode.season_number+'</b></div>')
                    foot.append('<div>E - <b>'+elem.episode.episode_number+'</b></div>')
                    noty.find('.notice__descr').append(foot)
                }

                if(elem.card.poster_path) Utils.imgLoad(noty.find('img'), TMDB.image('t/p/w200/'+elem.card.poster_path.replace(/^\//,'')),()=>{
                    noty.addClass('image--loaded')
                })

                noty.on('hover:enter',()=>{
                    Modal.close()

                    Activity.push({
                        url: '',
                        component: 'full',
                        id: elem.card.id,
                        method: elem.release ? 'movie' : 'tv',
                        card: elem.card,
                        source: elem.card.source
                    })
                })
                
                modal.append(noty)
            })

            Modal.open({
                title: Lang.translate('title_timetable'),
                size: 'medium',
                html: modal,
                onBack: ()=>{
                    Modal.close()
    
                    Controller.toggle('content')
                }
            })
        })

        body.append(item)
    }

    this.back = function(){
        Activity.backward()
    }

    this.start = function(){
        Controller.add('content',{
            link: this,
            toggle: ()=>{
                Controller.collectionSet(scroll.render())
                Controller.collectionFocus(last || false,scroll.render())

                Background.change(TMDB.image('t/p/w200/oXPYD4c3bLtfAS2FzwjZh7NWqo4.jpg'))
            },
            left: ()=>{
                if(Navigator.canmove('left')) Navigator.move('left')
                else Controller.toggle('menu')
            },
            right: ()=>{
                Navigator.move('right')
            },
            up: ()=>{
                if(Navigator.canmove('up')) Navigator.move('up')
                else Controller.toggle('head')
            },
            down: ()=>{
                if(Navigator.canmove('down')) Navigator.move('down')
            },
            back: this.back
        })

        Controller.toggle('content')
    }

    this.pause = function(){
        
    }

    this.stop = function(){
        
    }

    this.render = function(){
        return html
    }

    this.destroy = function(){
        destroyed = true
        if(unsubscribe) unsubscribe()
        if(cancel) cancel()
        network.clear()
        days.clear()
        scroll.destroy()

        html.remove()
    }
}

export default component