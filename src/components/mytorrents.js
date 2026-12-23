import Category from '../interaction/items/category'
import Background from '../interaction/background'
import Utils from '../utils/utils'
import Torserver from '../interaction/torserver'
import Arrays from '../utils/arrays'
import CardModule from '../interaction/card/module/module'
import Torrent from '../interaction/torrent'
import Controller from '../core/controller'
import Lang from '../core/lang'
import Select from '../interaction/select'
import Router from '../core/router'
import EmptyRouter from '../interaction/empty/module/router'
import Listener from './torrents/listener'
import WatchedHistory from '../interaction/watched_history'

/**
 * Компонент "Мои торренты"
 * @param {*} object 
 * @returns 
 */
function component(object){
    let comp = Utils.createInstance(Category, object, {
        empty: {
            router: 'mytorrents'
        }
    })

    comp.use(EmptyRouter, 0)

    let listener

    comp.use({
        onDestroy: function(){
            if(listener) listener.destroy()
        },
        onCreate: function(){
            Torserver.my(result=>{
                result.forEach(item => {
                    item.title = item.title.replace('[LAMPA] ','')
                    item.data = Arrays.decodeJson(item.data,{})

                    if(item.data.movie && item.data.movie.poster) {
                        item.poster = item.data.movie.poster
                    }

                    if (item.data.movie && item.data.movie.release_date) {
                        item.release_date = item.data.movie.release_date;
                    }
                    
                    if (item.data.movie && item.data.movie.first_air_date) {
                        item.first_air_date = item.data.movie.first_air_date;
                    }

                    if (item.data.movie && item.data.movie.original_name) {
                        item.original_name = item.data.movie.original_name;
                    }

                    item.params = {
                        module: CardModule.only('Card', 'Release', 'Callback', 'Icons')
                    }
                })

                this.build({
                    results: result,
                })
            }, this.empty.bind(this))
        },
        onInstance: function(item, data){
            item.use({
                onEnter: function(){
                    if(this.disabled) return

                    let movie = data.data.lampa && data.data.movie ? data.data.movie : false

                    if(listener) listener.destroy()

                    // update the watch history the same way as on the torrents page
                    if(movie){
                        let history = new WatchedHistory(movie)

                        listener = new Listener(movie)

                        listener.listener.follow('open',(e)=>{
                            history.set({
                                balanser_name: 'Torrent',
                                ...(movie.original_name && {season: e.element.season, episode: e.element.episode})
                            })
                        })
                    }

                    Torrent.open(data.hash, movie)
                },
                onFocus: function(){
                    Background.change(Utils.cardImgBackground(data))
                },
                onLong: function(){
                    if(this.disabled) return

                    let enabled = Controller.enabled().name
                    let menu    = []
                    
                    if(data.data.movie){
                        menu.push({
                            title: Lang.translate('title_card'),
                            onSelect: Router.call.bind(Router, 'full', data.data.movie)
                        })
                    }

                    menu.push({
                        title: Lang.translate('torrent_remove_title'),
                        subtitle: Lang.translate('torrent_remove_descr'),
                        onSelect: ()=>{
                            Torserver.remove(data.hash)

                            item.disable()

                            Controller.toggle(enabled)
                        }
                    })
                    
                    Lampa.Listener.send('mytorrents', {
                        type: 'onlong',
                        object: data,
                        menu: menu
                    })

                    Select.show({
                        title: Lang.translate('title_action'),
                        items: menu,
                        onBack: ()=>{
                            Controller.toggle(enabled)
                        }
                    })
                }
            })
        }
    })

    return comp
}

export default component
