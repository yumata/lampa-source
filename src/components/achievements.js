import Controller from '../core/controller'
import Scroll from '../interaction/scroll'
import Activity from '../interaction/activity/activity'
import Lang from '../core/lang'
import Utils from '../utils/utils'
import Manifest from '../core/manifest'
import Modal from '../interaction/modal'
import Layer from '../core/layer'
import Account from '../core/account/account'
import Permit from '../core/account/permit'
import Device from '../core/account/device'
import Empty from '../interaction/empty/empty'

let GROUPS = ['watch', 'taste', 'time', 'player', 'social'] // порядок групп как в каталоге CUB

function text(name, values){
    let result = Lang.translate(name)

    for(let key in (values || {})) result = result.replace('{' + key + '}', values[key])

    return result
}

function elem(cls, value){
    let node = $('<div></div>').addClass(cls)

    if(value !== undefined) node.text(value)

    return node
}

function date(time){
    let full = Utils.parseTime(time).full

    return Lang.selected(['en']) ? full : full.toLowerCase()
}

function numbers(item){
    let max   = Math.max(1, parseInt(item.max) || 1)
    let level = Math.min(max, Math.max(0, parseInt(item.level) || 0))

    return {
        level,
        max,
        progress: Math.max(0, parseInt(item.progress) || 0),
        next: parseInt(item.next) || 0
    }
}

/**
 * Строка состояния: «Уровень 2 из 6 · 12 из 50», «Получено 9 декабря», «Ещё не получено»
 */
function status(item){
    let n     = numbers(item)
    let parts = []

    if(n.max > 1 && n.level) parts.push(text('achievements_level', {level: n.level, max: n.max}))

    if(n.level >= n.max) parts.push(item.unlocked_at ? text('achievements_unlocked_at', {date: date(item.unlocked_at)}) : Lang.translate('achievements_unlocked'))
    else if(n.next > 1) parts.push(text('achievements_progress', {progress: Math.min(n.progress, n.next), next: n.next}))
    else parts.push(Lang.translate('achievements_locked'))

    return parts.join(' · ')
}

/**
 * Значок с CUB; не загрузился — звезда из спрайта
 */
function icon(box, item){
    let fallback = ()=>{
        box.empty().append('<svg><use xlink:href="#sprite-star"></use></svg>').addClass('loaded')
    }

    if(!item.icon) return fallback()

    let img = $('<img />')

    box.append(img)

    Utils.imgLoad(img, Utils.protocol() + Manifest.cub_domain + item.icon, ()=>{
        box.addClass('loaded')
    }, fallback)
}

/**
 * Окно с подробностями: значок, название, описание, прогресс до следующего уровня и шкала уровней
 * @param {object} item
 * @param {function} back - вернуть фокус на экран
 */
function details(item, back){
    let n      = numbers(item)
    let done   = n.level >= n.max
    let html   = elem('achievement-details').toggleClass('achievement-details--locked', !n.level).toggleClass('achievement-details--done', done)
    let head   = elem('achievement-details__head')
    let pic    = elem('achievement-details__icon')
    let levels = Array.isArray(item.levels) ? item.levels : []

    icon(pic, item)

    // строка над полосой: «Уровень 1 из 6» | плашка «6 из 10 до следующего уровня» (у полученного — дата) | «6 / 10»
    let label = n.max > 1 && n.level ? text('achievements_level', {level: n.level, max: n.max}) : Lang.translate(done ? 'achievements_unlocked' : 'achievements_locked')
    let hint  = ''
    let count = ''

    if(done && item.unlocked_at){
        // у одноуровневого дата прямо в подписи, иначе «Получено» и «Получено 5 декабря» рядом
        if(n.max > 1) hint = text('achievements_unlocked_at', {date: date(item.unlocked_at)})
        else label = text('achievements_unlocked_at', {date: date(item.unlocked_at)})
    }
    else if(n.next > 1){
        hint  = text(n.level ? 'achievements_to_next' : 'achievements_to_unlock', {progress: Math.min(n.progress, n.next), next: n.next})
        count = Math.min(n.progress, n.next) + ' / ' + n.next
    }

    let fill = elem('achievement-details__fill').css('width', (done ? 100 : n.next ? Math.min(100, Math.round(n.progress / n.next * 100)) : 0) + '%')

    fill.toggleClass('hide', !done && !n.progress)

    let row = elem('achievement-details__row').append(elem('achievement-details__label', label))

    if(hint) row.append(elem('achievement-details__hint', hint))
    if(count) row.append(elem('achievement-details__count', count))

    head.append(pic, elem('achievement-details__info').append(
        elem('achievement-details__title', item.title || ''),
        elem('achievement-details__descr', item.descr || ''),
        row,
        elem('achievement-details__bar').append(fill)
    ))

    html.append(head)

    // шкала уровней — только если их несколько: у одноуровневой всё сказано выше
    if(levels.length > 1){
        let steps = elem('achievement-details__steps')

        levels.forEach((goal, i)=>{
            let step  = elem('achievement-details__step')
            let node  = elem('achievement-details__node').append($('<span></span>').text(goal))
            let title = text('achievements_step', {level: i + 1})

            if(i < n.level){
                step.addClass('achievement-details__step--done')

                node.append('<svg viewBox="0 0 12 10"><path d="M1 5.2L4.3 8.5L11 1.5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>')

                title = Lang.translate(i == n.level - 1 ? 'achievements_step_current' : 'achievements_unlocked')

                if(i == n.level - 1) step.addClass('achievement-details__step--current')
            }
            else if(i == n.level){
                step.addClass('achievement-details__step--progress')

                title = Lang.translate('achievements_step_progress')
            }

            steps.append(step.append(node, elem('achievement-details__step-title', title)))
        })

        html.append(elem('achievement-details__levels').append(elem('achievement-details__subtitle', Lang.translate('achievements_levels')), steps))
    }

    Modal.open({
        title: '',
        html,
        size: 'large',
        onBack: ()=>{
            Modal.close()

            back()
        }
    })
}

/**
 * Плитка достижения
 * @param {object} item - {code, group, icon, title, descr, level, max, levels, progress, next, unlocked_at}
 * @param {{onFocus:function, onBack:function}} emit
 */
function tile(item, emit){
    let n    = numbers(item)
    let node = $(`<div class="achievement selector">
        <div class="achievement__icon"></div>
        <div class="achievement__body">
            <div class="achievement__title"></div>
            <div class="achievement__descr"></div>
            <div class="achievement__status"></div>
        </div>
    </div>`)

    node.toggleClass('achievement--locked', !n.level).toggleClass('achievement--done', n.level >= n.max)

    node.find('.achievement__title').text(item.title || '')
    node.find('.achievement__descr').text(item.descr || '')
    node.find('.achievement__status').text(status(item))

    // полоска до следующего уровня; у пройденных и одношаговых её нет
    if(n.level < n.max && n.next > 1){
        let bar = elem('achievement__bar').append(elem('achievement__bar-fill'))

        bar.children().css('width', Math.min(100, Math.round(n.progress / n.next * 100)) + '%')

        node.find('.achievement__body').append(bar)
    }

    icon(node.find('.achievement__icon'), item)

    node.on('hover:focus', ()=>{
        emit.onFocus(node[0])
    }).on('hover:hover hover:touch', ()=>{
        // build() общий: не все экраны передают onHover
        if(emit.onHover) emit.onHover(node[0])
    }).on('hover:enter', ()=>{
        details(item, emit.onBack)
    })

    return node
}

/**
 * Шапка своего экрана: подпись, заголовок и описание, прогресс «Открыто N из M» с полосой, справа кубок (sprite-achievements-hero)
 * @param {integer} unlocked
 * @param {integer} total
 */
function hero(unlocked, total){
    let node = $(`<div class="achievements-hero">
        <div class="achievements-hero__body">
            <div class="achievements-hero__label"><svg><use xlink:href="#sprite-achievements"></use></svg><span></span></div>
            <div class="achievements-hero__title"></div>
            <div class="achievements-hero__descr"></div>
        </div>
        <div class="achievements-hero__progress">
            <div class="achievements-hero__count"></div>
            <div class="achievements-hero__line">
                <div class="achievements-hero__bar"><div class="achievements-hero__fill"></div></div>
                <div class="achievements-hero__total"><span></span><svg><use xlink:href="#sprite-achievements"></use></svg></div>
            </div>
        </div>
        <div class="achievements-hero__art"><svg><use xlink:href="#sprite-achievements-hero"></use></svg></div>
    </div>`)

    node.find('.achievements-hero__label span').text(Lang.translate('achievements_title'))
    node.find('.achievements-hero__title').text(Lang.translate('achievements_hero_title'))
    node.find('.achievements-hero__descr').text(Lang.translate('achievements_hero_descr'))
    node.find('.achievements-hero__count').text(text('achievements_summary', {unlocked, total}))
    node.find('.achievements-hero__total span').text(unlocked + ' / ' + total)

    // ни одного — пустая полоса, иначе не уже точки на её конце
    node.find('.achievements-hero__fill').toggleClass('hide', !unlocked).css('width', (total ? Math.round(unlocked / total * 100) : 0) + '%')

    return node
}

/**
 * Достижения: сводка «Открыто 5 из 26» (на своём экране — шапка) и плитки по группам
 * @param {{achievements:array, unlocked:integer, total:integer}} result
 * @param {{onFocus:function, onBack:function}} emit
 * @param {{hero:boolean}} [options]
 * @returns {{html:jQuery, items:array}} items — плитки для навигации пульта
 */
function build(result, emit, options){
    let list     = Array.isArray(result && result.achievements) ? result.achievements.filter((a)=>a && a.code) : []
    let total    = parseInt(result && result.total) || list.length
    let unlocked = parseInt(result && result.unlocked) || 0
    let html     = elem('achievements')
    let items    = []

    if(!list.length){
        html.append(elem('achievements__empty', Lang.translate('achievements_empty')))

        return {html, items}
    }

    if(options && options.hero) html.append(hero(unlocked, total))
    else{
        let bar = elem('achievements__summary-bar').append(elem('achievements__summary-fill'))

        bar.children().css('width', (total ? Math.round(unlocked / total * 100) : 0) + '%')

        html.append(elem('achievements__summary').append(elem('achievements__summary-text', text('achievements_summary', {unlocked, total})), bar))
    }

    // неизвестные группы (новые на сервере) — в конце
    let groups = GROUPS.concat(list.map((a)=>a.group).filter((g, i, all)=>g && GROUPS.indexOf(g) == -1 && all.indexOf(g) == i))

    groups.forEach((group)=>{
        let rows = list.filter((a)=>a.group == group)

        if(!rows.length) return

        let grid = elem('achievements__grid')

        rows.forEach((item)=>{
            let node = tile(item, emit)

            grid.append(node)

            items.push(node[0])
        })

        let title = Lang.translate('achievements_group_' + group)

        html.append(elem('achievements__group').append(elem('achievements__group-title', title.indexOf('achievements_group_') == 0 ? group : title), grid))
    })

    return {html, items}
}

/**
 * Экран достижений: свои (Account.Achievements.list) или друга ({friend_id})
 * @param {{friend_id:integer, title:string}} object
 */
function component(object){
    let scroll    = new Scroll({mask: true, over: true, step: 300})
    let html      = elem('achievements-screen')
    let friend_id = parseInt(object.friend_id) || 0
    let destroyed = false
    let last, empty

    this.create = function(){
        this.activity.loader(true)

        scroll.minus()

        scroll.onAnimateEnd = scroll.onScroll = ()=>{
            Layer.visible(scroll.render(true))
        }

        let done = (result)=>{
            if(destroyed) return

            let view = build(result, {
                onFocus: (node)=>{
                    last = node

                    scroll.update($(node), true)
                },
                onHover: (node)=>{
                    last = node
                },
                onBack: ()=>{
                    Controller.toggle('content')
                }
            }, {hero: true})

            if(!view.items.length) return this.empty({
                title: Lang.translate('achievements_empty')
            })

            html.append(scroll.render())

            scroll.append(view.html.addClass('achievements--screen'))

            this.finish()
        }

        let fail = (e)=>{
            if(destroyed) return

            // CUB отвечает на закрытый раздел {error, code: 403}, Lampa без входа — {decode_code: 403}
            let closed = e && (e.code == 403 || e.decode_code == 403)

            if(closed && friend_id) this.empty({
                title: Lang.translate('achievements_closed'),
                descr: ''
            })
            else if(closed || !Permit.token) this.empty({
                title: Lang.translate('achievements_title'),
                descr: Lang.translate('achievements_signin'),
                login: !Permit.token
            })
            else this.empty({
                title: Lang.translate('title_error'),
                // текст ответа CUB, иначе расшифровка Reguest (нет сети / 500 / таймаут)
                descr: (e && typeof e.text == 'string' && e.text) || (e && typeof e.decode_error == 'string' && e.decode_error) || Lang.translate('network_noconnect')
            })
        }

        if(friend_id) Account.Achievements.friend(friend_id, done, fail)
        else Account.Achievements.list(done, fail)

        return this.render()
    }

    /**
     * Пустой экран (как в ленте и закладках): «Обновить» Empty добавляет сам, без входа — ещё «Выполнить вход»
     * @param {{title:string, descr:string, login:boolean}} params
     */
    this.empty = function(params){
        let buttons = []

        if(params.login){
            buttons.push({
                title: Lang.translate('settings_cub_signin_button'),
                onEnter: ()=>{
                    Device.login(()=>{
                        if(destroyed) return

                        if(Permit.token) Activity.replace()
                        else Controller.toggle('content')
                    })
                }
            })
        }

        empty = new Empty({
            title: params.title,
            descr: params.descr,
            width: 'medium',
            buttons
        })

        html.append(empty.render(true))

        this.start = empty.start.bind(empty)

        this.finish()
    }

    this.finish = function(){
        this.activity.loader(false)

        this.activity.toggle()
    }

    this.start = function(){
        if(Activity.active().activity !== this.activity) return

        Controller.add('content', {
            link: this,
            toggle: ()=>{
                Controller.collectionSet(scroll.render())
                Controller.collectionFocus(last || false, scroll.render())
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
                Navigator.move('down')
            },
            back: ()=>{
                Activity.backward()
            }
        })

        Controller.toggle('content')
    }

    this.pause = function(){}

    this.stop = function(){}

    this.render = function(){
        return html
    }

    this.destroy = function(){
        destroyed = true

        scroll.destroy()

        if(empty) empty.destroy()

        html.remove()
    }
}

component.build = build

export default component
