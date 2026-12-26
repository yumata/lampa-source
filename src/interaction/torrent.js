import Storage from '../core/storage/storage'
import Modal from './modal'
import Controller from '../core/controller'
import Utils from '../utils/utils'
import Template from './template'
import Arrays from '../utils/arrays'
import Player from '../interaction/player'
import Timeline from '../interaction/timeline'
import Activity from './activity/activity'
import Torserver from '../interaction/torserver'
import Api from '../core/api/api'
import Android from '../core/android'
import Favorite from '../core/favorite'
import Platform from '../core/platform'
import Select from './select'
import Noty from './noty'
import Lang from '../core/lang'
import Loading from './loading'
import Request from '../utils/reguest'
import subsrt from "../utils/subsrt/subsrt";
import Keypad from '../core/keypad'
import {createEta, preloadDetail} from './media_loading_data'

let SERVER = {}

let timers = {}
let viewed_listener

let callback
let callback_back

let autostart_timer
let autostart_progress

let formats = [
    'asf',
    'wmv',
    'divx',
    'avi',
    'mp4',
    'm4v',
    'mov',
    '3gp',
    '3g2',
    'mkv',
    'trp',
    'tp',
    'mts',
    'mpg',
    'mpeg',
    'dat',
    'vob',
    'rm',
    'rmvb',
    'm2ts',
    'ts'
]

let formats_individual = ['vob', 'm2ts']

function start(element, movie){
    SERVER.object = element

    if(movie) SERVER.movie  = movie

    if(Platform.is('android') && !Storage.field('internal_torrclient')){
        Android.openTorrent(SERVER)

        if(movie && movie.id) Favorite.add('history', movie, 100)

        if(callback) callback()
    } 
    else if(Torserver.url()){
        loading()
        connect()
    }
    else install()
}

function open(hash, movie){
    SERVER.hash = hash

    if(movie) SERVER.movie = movie

    if(Platform.is('android') && !Storage.field('internal_torrclient')){
        Android.playHash(SERVER)

        if(callback) callback()
    } 
    else if(Torserver.url()){
        loading()

        // из «Мои торренты» соединение не проверяется (connect() пропускается), поэтому gstreamer проверяем здесь,
        // иначе gst_work остаётся false и ссылка потока строится как /stream при включённом «Транскодировании»
        Torserver.gstCheck()

        files()
    }
    else install()
}

function loading(){
    Modal.open({
        title: '',
        html: window.iskraDesktop ? $('<div class="tsStage"><i></i><b>Подключаемся к TorrServer</b><small>Esc — отменить</small></div>') : Template.get('modal_loading'),
        size: 'large',
        mask: true,
        onBack: ()=>{
            Modal.close()

            close()
        }
    })
}

function connect(){
    Torserver.connected(()=>{
        hash()
    },(echo)=>{
        Torserver.error()
    })
}

function hash(){
    Torserver.hash({
        title: SERVER.object.title,
        link: SERVER.object.MagnetUri || SERVER.object.Link,
        poster: SERVER.object.poster,
        data:{
            lampa: true,
            movie: SERVER.movie
        }
    },(json)=>{
        SERVER.hash = json.hash
        files(json)
    },(echo)=>{
        //Torserver.error()

        let jac = Storage.field('parser_torrent_type') == 'jackett'

        let tpl = Template.get('torrent_nohash',{
            title: Lang.translate('title_error'),
            text: Lang.translate('torrent_parser_no_hash'),
            url: SERVER.object.MagnetUri || SERVER.object.Link,
            echo: echo
        })

        if(jac) tpl.find('.is--torlook').remove()
        else    tpl.find('.is--jackett').remove()

        Modal.update(tpl)
    })
}

// Do not queue overlapping requests while a slow server is resolving a magnet.
function desktopFiles(initial){
    const key = SERVER.hash, start = Date.now()
    const retry = ()=>{
        if(SERVER.hash !== key) return
        if(Date.now() - start >= 90000){
            Modal.update(Template.get('error',{title:Lang.translate('title_error'),text:Lang.translate('torrent_parser_timeout')}))
            if(!window.lampaIsSaving || !window.lampaIsSaving(key)) Torserver.drop(key)
        } else timers.files = setTimeout(poll,850)
    }
    const accept = json=>{
        if(SERVER.hash !== key) return
        if(!json || !json.file_stats || !json.file_stats.length) return retry()
        const display = viewed=>{
            if(SERVER.hash === key) show(json.file_stats, viewed || [])
        }
        if(Storage.field('torrserver_tracktimecode')) Torserver.viewed(key, display, ()=>display([]))
        else display([])
    }
    const poll = ()=>{
        if(SERVER.hash !== key) return
        $('.tsStage b').text('Получаем список файлов · '+Math.floor((Date.now()-start)/1000)+' с')
        Torserver.files(key, accept, retry)
    }
    if(initial && initial.file_stats && initial.file_stats.length) accept(initial)
    else poll()
}

function files(initial){
    if(window.iskraDesktop) return desktopFiles(initial)
    let repeat = 0;

    timers.files = setInterval(function(){
        repeat++;

        Torserver.files(SERVER.hash,(json)=>{
            if(json.file_stats){
                clearInterval(timers.files)

                if(Storage.field('torrserver_tracktimecode')){
                    Torserver.viewed(SERVER.hash, (viewed)=>{
					    show(json.file_stats, viewed || [])
				    }, ()=>{
					    show(json.file_stats, [])
				    })
			    }
			    else{
				    show(json.file_stats)
			    }
			}
		})

        if(repeat >= 45){
            Modal.update(Template.get('error',{title: Lang.translate('title_error'),text: Lang.translate('torrent_parser_timeout')}))

            Torserver.clear()
            Torserver.drop(SERVER.hash)
        }
    },2000)
}

function install(){
    Modal.open({
        title: '',
        html: Template.get('torrent_install',{}),
        size: 'large',
        onBack: ()=>{
            Modal.close()

            Controller.toggle('content')
        }
    })
}

function show(files, viewed){
    files.sort((a, b)=>{
        let an = a.path.replace(/\d+/g, (m) => m.length > 3 ? m : ('000' + m).substr(-4))
        let bn = b.path.replace(/\d+/g, (m) => m.length > 3 ? m : ('000' + m).substr(-4))
        return an.localeCompare(bn)
    })
    let active   = Activity.active(),
        movie    = active.movie || SERVER.movie || {}

    let plays = Torserver.clearFileName(files.filter((a)=>{
        let exe = a.path.split('.').pop().toLowerCase()

        return formats.indexOf(exe) >= 0
    }))

    let seasons  = []

    plays.forEach(element => {
        let info = Torserver.parse({
            movie: movie,
            files: plays,
            filename: element.path_human,
            path:  element.path
        })
        
        if(info.serial && info.season && seasons.indexOf(info.season) == -1){
            seasons.push(info.season)
        }
    })

    if(seasons.length){
        Api.seasons(movie, seasons, (data)=>{
            list(plays, {
                movie: movie,
                seasons: data,
                files: files,
				viewed: viewed || []
            })
        })
    }
    else{
        list(plays, {
            movie: movie,
            files: files,
			viewed: viewed || []
        })
    }
}

function parseSubs(path, files){
    let name  = path.split('/').pop().split('.').slice(0,-1).join('.')
    let index = -1
    const supportedFormats = subsrt.list()

    let subtitles = files.filter((a)=>{
        let short = a.path.split('/').pop()
        let issub = supportedFormats.indexOf(a.path.split('.').pop().toLowerCase()) >= 0

        return short.indexOf(name) >= 0 && issub
    }).map(a=>{
        index++
        const segments = a.path.split('/')
        segments.pop() // drop filename
        const label = segments.slice(1).join(' - ') // drop initial folder and concat the rest

        return {
            label: label,
            url: Torserver.stream(a.path, SERVER.hash, a.id).replace('&preload','&play'),
            index: index
        }
    })

    return subtitles.length ? subtitles : false
}

function preload(data, run){
    let has_server = Torserver.ip() && data.url.indexOf(Torserver.ip()) > -1
    let has_preload = data.url.indexOf('&preload') > -1
    let need_preload = has_server && has_preload

    if(need_preload){
        let checkout
        let network = new Request()
        let first   = true
        let stopped = false
        let last_bytes  = 0
        let last_change = Date.now()
        let eta = createEta()

        let stop = ()=>{
            stopped = true

            clearTimeout(checkout)

            network.clear()

            Loading.stop()
        }

        Loading.start(stop, '', {media: data})

        let next = ()=>{
            if(stopped) return

            if(Date.now() - last_change > 30000){
                stop()
                if(window.iskraDesktop) Noty.show('Нет новых данных 30 секунд. Проверьте раздающих или выберите другую раздачу.')
            }
            else checkout = setTimeout(update, window.iskraDesktop ? 650 : 1000)
        }

        let update = ()=>{
            network.timeout(2000)

            network.silent(first ? data.url : data.url.replace('&preload', '&stat'), function (res) {
                if(stopped) return

                let pb = res.preloaded_bytes || 0,
                    ps = res.preload_size || 0,
                    sp = res.download_speed ? Utils.bytesToSize(res.download_speed * 8, true) : '0.0'

                if(window.iskraDesktop && ps > 0) ps = Math.min(ps,data.length > 8000000000 ? 16777216 : 8388608,data.length || ps)
                let progress = Math.min(100,((pb * 100) / ps ))

                if(progress >= 95 || isNaN(progress)){
                    stop()

                    run()
                }
                else{
                    if(pb > last_bytes){
                        last_bytes  = pb
                        last_change = Date.now()
                    }

                    Loading.setProgress(progress, preloadDetail(res, sp, eta.push(pb, ps, res.download_speed)))

                    next()
                }
            }, next)

            first = false
        }

        update()
    }
    else run()
}

function list(items, params){
    let html     = $('<div class="torrent-files"></div>')
    let playlist = []
    let views    = {}
    let scroll_to_element
    let first_item

    Lampa.Listener.send('torrent_file',{type:'list_open',items, params})

    let folder = ''

    items.forEach((element, inx) => {
        let exe  = element.path.split('.').pop().toLowerCase()
        let info = Torserver.parse({
            movie: params.movie,
            files: items,
            filename: element.path_human,
            path:  element.path,
            is_file: formats_individual.indexOf(exe) >= 0,
        })
        // Привязываем к карточке, только если хеш из названия: хеш из пути файла от названия карточки не зависит.
        // Серию 0 парсер ставит, когда номер не распознан — такую не привязываем
        let view = Timeline.view(info.hash, info.by_title && (!info.serial || info.episode) ? Timeline.link(params.movie, info.season, info.episode) : null)
		let serverView = (params.viewed || []).filter((v)=>{
			return v.file_index == element.id
		})[0]

		if(params.movie && params.movie.runtime){
			view.duration = params.movie.runtime * 60
		}

		if(Storage.field('torrserver_tracktimecode') && serverView && serverView.timecode > 0){
			let old_time = view.time

			view.time = Math.round(serverView.timecode)

			if(view.duration > 0){
				view.percent = Math.min(
				    100,
				    Math.round(view.time / view.duration * 100)
			    )
			}

			// update only if the timecode differs from the local one
			if(old_time !== view.time) Timeline.update(view)
		}

        let item

        Arrays.extend(element, {
            season: info.season,
            episode: info.episode,
            title: element.path_human,
            first_title:  params.movie.name || params.movie.title,
            card: params.movie,
            size: Utils.bytesToSize(element.length),
            url: Torserver.stream(element.path, SERVER.hash, element.id),
            torrent_hash: SERVER.hash,
            ffprobe: SERVER.object && SERVER.object.ffprobe ? SERVER.object.ffprobe : false,
            timeline: view,
            air_date: '--',
            img: './img/img_broken.svg',
            exe: exe,

			viewed: (time)=>{
				if(Storage.field('torrserver_tracktimecode')){
				    Torserver.viewedSet(SERVER.hash, element.id, time)
				}
			}
         })

        if(params.seasons){
            let episodes = params.seasons[info.season]

            element.title = (info.episode ? info.episode + ' / ' : '') + element.path_human
            element.fname = element.title

            if(episodes){
                let episode = episodes.episodes.filter((a)=>{
                    return a.episode_number == info.episode
                })[0]

                if(episode){
					if(episode.runtime){
						view.duration = episode.runtime * 60
					}

					if(Storage.field('torrserver_tracktimecode') && serverView && serverView.timecode > 0){
						let old_time = view.time

						view.time = Math.round(serverView.timecode)

						if(view.duration > 0){
							view.percent = Math.min(
							    100,
								Math.round(view.time / view.duration * 100)
							)
						}

						if(old_time !== view.time) Timeline.update(view)
					}

                    element.title    = info.episode + ' / ' +episode.name
                    element.air_date = Utils.parseTime(episode.air_date).full
                    element.fname    = episode.name

                    if(episode.still_path) element.img  = Api.img(episode.still_path)
                    else if(episode.img)   element.img  = episode.img
                }
            }

            if(info.episode){
                item = Template.get('torrent_file_serial', element)

                item.find('.torrent-serial__content').append(Timeline.render(view))
            }
            else{
                item = Template.get('torrent_file', element)

                item.append(Timeline.render(view))
            }
        }
        else if(items.length == 1 && params.movie && !params.movie.name){
            element.fname = params.movie.title || element.title

            if(params.movie.backdrop_path) element.img = Api.img(params.movie.backdrop_path)

            item = Template.get('torrent_file_serial', element)

            item.find('.torrent-serial__line').empty().text(params.movie.tagline || '')

            item.find('.torrent-serial__episode').remove()

            item.find('.torrent-serial__content').append(Timeline.render(view))
        }
        else{
            item = Template.get('torrent_file', element)

            item.append(Timeline.render(view))

            if(params.movie.title) element.title = params.movie.title
        }

        if(element.img !== './img/img_broken.svg') element.thumbnail = element.img

        item[0].visibility = 'hidden'

        views[element.id] = {view: view, duration: view.duration, server: serverView ? serverView.timecode || 0 : 0, element: element}

        if(view.percent > 0) scroll_to_element = item

        element.subtitles = parseSubs(element.path, params.files)

        element.title = (element.fname || element.title).replace(/<[^>]*>?/gm, '')
        element.subtitle = element.episode ? Lang.translate('torrent_serial_episode') + ': ' + element.episode : ''

        // копируем объект, чтобы не было ссылок на один и тот же объект в плейлисте
        let playlist_element = {}

        for(let a in element){
            playlist_element[a] = element[a]
        }

        playlist.push(playlist_element)

        element.playlist = playlist

        item.on('hover:enter',()=>{
            stopAutostart()

            // если это андроид, но не андроид, то нефиг смотреть
            if(navigator.userAgent.toLowerCase().indexOf('android') >= 0 && !Platform.is('android') && !Torserver.gstWork()) return Platform.install('apk')

            if(params.movie.id) Favorite.add('history', params.movie, 100)

            preload(element, ()=>{
                Player.play(element)

                Player.callback(()=>{
                    Controller.toggle('modal')
                })

                Player.playlist(playlist)

                if(callback){
                    callback()
            
                    callback = false
                }

                Lampa.Listener.send('torrent_file',{type:'onenter',element,item,items,params})
            })
        }).on('hover:long',()=>{
            stopAutostart()

            let enabled = Controller.enabled().name

            let menu = [
                {
                    title: Lang.translate('time_reset'),
                    timeclear: true
                },
                {
                    title: Lang.translate('time_viewed'),
                    timefull: true
                }
            ]

            if(Platform.is('webos')){
                menu.push({
                    title: Lang.translate('player_lauch') + ' - WebOS',
                    player: 'webos'
                })
            }
            
            if(Platform.is('android')){
                menu.push({
                    title: Lang.translate('player_lauch') + ' - Android',
                    player: 'android'
                })
            }

            if(Platform.desktop()){
                menu.push({
                    title: Lang.translate('player_lauch') + ' - ' + Lang.translate('settings_param_player_outside'),
                    player: 'other'
                })
            }
            
            menu.push({
                title: Lang.translate('player_lauch') + ' - Lampa',
                player: 'lampa'
            })

            menu.push({
                title: Lang.translate('copy_link'),
                link: true
            })

            Lampa.Listener.send('torrent_file',{type:'onlong',element,item,menu,items,params})

            Select.show({
                title: Lang.translate('title_action'),
                items: menu,
                onBack: ()=>{
                    Controller.toggle(enabled)
                },
                onSelect: (a)=>{
                    
                    if(a.timeclear){
                        view.percent  = 0
                        view.time     = 0
                        view.duration = 0

                        element.timeline = view
                        
                        Timeline.update(view)

                        if(Storage.field('torrserver_tracktimecode')){
						    Torserver.viewedSet(SERVER.hash, element.id, 0)
                        }
				    }

                    if(a.timefull){
                        view.percent  = 100
                        view.time     = view.duration

                        element.timeline = view
                        
                        Timeline.update(view)
                    }

                    if(a.link){
                        Utils.copyTextToClipboard(element.url.replace('&preload','&play'),()=>{
                            Noty.show(Lang.translate('copy_secuses'))
                        },()=>{
                            Noty.show(Lang.translate('copy_error'))
                        })
                    }

                    Controller.toggle(enabled)

                    if(a.player){
                        Player.runas(a.player)

                        item.trigger('hover:enter')
                    }
                }
            })
        }).on('hover:focus',()=>{
            Lampa.Listener.send('torrent_file',{type:'onfocus',element,item,items,params})
        }).on('visible',()=>{
            let img = item.find('img')

            img[0].onload = ()=>{
                img.addClass('loaded')
            }

            img[0].src = img.attr('data-src')
        })

        if(element.folder_name && element.folder_name !== folder){
            html.append($('<div class="torrnet-folder-name'+(folder ? '' : ' selector')+'">'+element.folder_name+'</div>'))

            folder = element.folder_name
        }

        html.append(item)

        if(!first_item) first_item = item

        Lampa.Listener.send('torrent_file',{type:'render',element,item,items,params})
    })

    if(items.length == 0) html = Template.get('error',{title: Lang.translate('empty_title'),text: Lang.translate('torrent_parser_nofiles')})
    else Modal.title(Lang.translate('title_files'))

    if(playlist.length == 1) autostart(first_item)

    Modal.update(html)

    if(Storage.field('torrserver_tracktimecode')){
        document.removeEventListener('visibilitychange', viewed_listener)

        viewed_listener = ()=>{
            if(!document.hidden) refreshViewed(views, params)
        }

        document.addEventListener('visibilitychange', viewed_listener)
    }

    if(scroll_to_element) Controller.collectionFocus(scroll_to_element,Modal.scroll().render())
}

function refreshViewed(views, params){
    if(!Storage.field('torrserver_tracktimecode') || !SERVER.hash) return

    Torserver.viewed(SERVER.hash, (viewed)=>{
        let last

        ;(viewed || []).slice().sort((a, b)=>a.file_index - b.file_index).forEach((sv)=>{
            let item = views[sv.file_index]
            let time = sv.timecode || 0

            if(!item || time === item.server) return

            item.server = time

            let view = item.view

            if(!view.duration) view.duration = item.duration

            view.time = time

            if(view.duration > 0) view.percent = Math.min(100, Math.round(view.time / view.duration * 100))

            Timeline.update(view)

            // the last played episode is the one with the highest file index among the updated ones
            if(!last || item.element.id > last.id) last = item.element
        })

        if(last) Lampa.Listener.send('torrent_file',{type:'onviewed',element:last,params})
    }, ()=>{})
}

function autostart(item){
    if(window.iskraDesktop){
        stopAutostart()
        autostart_timer = setTimeout(()=>{
            stopAutostart()
            if(item && document.contains(item[0])) item.trigger('hover:enter')
        },450)
        Keypad.listener.follow('keydown', listenKeydown)
        return
    }
    let tim = Date.now()
    let div = $('<div class="torrent-serial__progress"></div>')
    
    autostart_timer = setInterval(()=>{
        let dif = (Date.now() - tim) / 1000

        div.css('height', Math.round(dif / 10 * 100) + '%')

        if(dif > 10){
            stopAutostart()

            item.trigger('hover:enter')
        }
    },10)

    Keypad.listener.follow('keydown', listenKeydown)

    autostart_progress = div

    item.prepend(div)
}

function listenKeydown(){
    stopAutostart()

    Keypad.listener.remove('keydown', listenKeydown)
}

function stopAutostart(){
    if(window.iskraDesktop) Keypad.listener.remove('keydown', listenKeydown)
    clearInterval(autostart_timer)

    if(autostart_progress) autostart_progress.remove()

    autostart_progress = null
}

function opened(call){
    callback = call
}

function back(call){
    callback_back = call
}

function close(){
    if(window.iskraDesktop) stopAutostart()
    if(!window.lampaIsSaving || !window.lampaIsSaving(SERVER.hash)) Torserver.drop(SERVER.hash)

    Torserver.clear()

    clearInterval(timers.files)

    document.removeEventListener('visibilitychange', viewed_listener)

    if(callback_back){
        callback_back()
    }
    else{
        Controller.toggle('content')
    }
    
    callback_back = false

    SERVER = {}

    clearInterval(autostart_timer)

    Lampa.Listener.send('torrent_file',{type:'list_close'})
}

export default {
    start,
    open,
    opened,
    back
}
