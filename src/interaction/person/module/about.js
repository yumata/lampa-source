import Template from '../../template'
import TMDB from '../../../core/api/sources/tmdb'
import Lang from '../../../core/lang'
import Utils from '../../../utils/utils'
import Modal from '../../modal'
import Controller from '../../../core/controller'
import Noty from '../../noty'
import Storage from '../../../core/storage/storage'
import Account from '../../../core/account/account'
import Manifest from '../../../core/manifest'
import Arrays from '../../../utils/arrays'

export default {
    onCreate: function(){
        this.html = Template.js('person_start',{
            name: this.data.name,
            birthday: this.data.birthday ? Utils.parseTime(this.data.birthday).full : Lang.translate('player_unknown'),
            place: this.data.place_of_birth || Lang.translate('player_unknown')
        })

        this.prefix = Template.prefix(this.html, 'person-start')
        if(window.desktopActorLists) window.desktopActorLists(this.html, this.data)

        this.subscribed = Storage.get('person_subscribes_id','[]').find(a=>a == this.data.id)

        Utils.imgLoad(this.prefix.img, this.data.profile_path ? TMDB.img(this.data.profile_path, 'w500') : this.data.img || 'img/img_broken.svg', (img)=>{
            img.addClass('loaded')
        })

        if(window.lampa_settings.account_use){
            this.emit('subscribe', this.subscribed)

            // список приходит заново после смены профиля: у каждого профиля свои подписки
            this.listenerSubscribes = (e)=>{
                if(e.name !== 'person_subscribes_id') return

                this.subscribed = Storage.get('person_subscribes_id','[]').find(a=>a == this.data.id)

                this.emit('subscribe', this.subscribed)
            }

            Storage.listener.follow('change', this.listenerSubscribes)
        }

        this.html.find('.button--info').on('hover:enter',()=>{
            if(this.data.biography){
                Modal.open({
                    title: this.data.name,
                    size: 'large',
                    html: $('<div class="about">'+this.data.biography.replace(/\n/g, '<br>')+'</div>'),
                    onBack: ()=>{
                        Modal.close()

                        Controller.toggle('content')
                    }
                })
            }
            else{
                Noty.show(Lang.translate('empty_title_two'))
            }
        }).on('hover:focus hover:enter hover:hover',(e)=>{
            this.last = e.target
        })

        if(window.lampa_settings.account_use){
            this.html.find('.button--subscribe').on('hover:enter',()=>{
                if(!Account.Permit.access) return Account.Modal.account()
                
                let subscribes = Storage.get('person_subscribes_id','[]')

                this.subscribed = subscribes.find(a=>a == this.data.id)

                if(!this.subscribed && !Account.hasPremium()) return Account.Modal.premium()

                let person = Arrays.clone(this.data)

                // Пихают там всякие иконки и прочее, удаляем лишнее
                delete person.biography

                let profile     = Account.Permit.profile.id
                let unsubscribe = Boolean(this.subscribed)

                Lampa.Network.silent(Utils.protocol() + Manifest.cub_domain + '/api/person/' + (unsubscribe ? 'unsubscribe' : 'subscribe'), ()=>{
                    // пока шёл запрос, профиль сменили — его список придёт отдельно
                    if(Account.Permit.profile.id !== profile) return

                    // за время запроса список мог обновиться
                    subscribes = Storage.get('person_subscribes_id','[]')

                    if(unsubscribe) Arrays.remove(subscribes, this.data.id)
                    else if(subscribes.indexOf(this.data.id) == -1) subscribes.push(this.data.id)

                    Storage.set('person_subscribes_id', subscribes)

                    this.subscribed = subscribes.find(a=>a == this.data.id)

                    this.emit('subscribe', this.subscribed)

                    if(this.subscribed) Noty.show(Lang.translate('subscribe_person_success'))
                },(err)=>{
                    if(err.responseJSON && err.responseJSON.code == 555) Account.Modal.premium()
                    else Noty.show(Lang.translate('subscribe_error'))
                },{
                    person: JSON.stringify(person)
                },{
                    headers: {
                        token: Account.Permit.token,
                        profile: profile
                    }
                })
            }).on('hover:focus hover:enter hover:hover',(e)=>{
                this.last = e.target
            })
        }
        else this.html.find('.button--subscribe').remove()
    },

    onDestroy: function(){
        if(this.listenerSubscribes) Storage.listener.remove('change', this.listenerSubscribes)
    },

    onSubscribe: function(subscribed){
        this.html.find('.button--subscribe svg path:nth-of-type(2)').setAttribute('fill', subscribed ? 'currentColor' : 'transparent')
        this.html.find('.button--subscribe span').text(Lang.translate(subscribed ? 'title_unsubscribe' : 'title_subscribe'))
    }
}