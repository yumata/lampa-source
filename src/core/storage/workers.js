import Storage from './storage'
import Cloud from './cloud'
import Arrays from '../../utils/arrays'
import Socket from '../socket'
import Account from '../account/account'
import Listener from '../account/listener'

class WorkerArray{
    constructor(field){
        this.field  = field
        this.empty  = []
        this.data   = []
        this.limit  = 3000
        this.loaded = false
        this.update_time = 0
        this.owner  = 0 // профиль, которому принадлежит текущий список, 0 — без аккаунта
        this.send_timers = {}
        this.send_rate   = { count: 0, reset: 0 }
    }

    /**
     * Можно ли отправлять изменения. Список значений — сразу: что было на устройстве до запуска, известно (known)
     */
    ready(){
        return true
    }

    /**
     * Запомнить то, что уже есть на устройстве, чтобы до загрузки с сервера отправлять только новое
     */
    known(){
        this.data = Arrays.clone(Storage.get(this.field, '[]') || [])
    }

    /**
     * Под именем списка всегда лежит список текущего профиля, поэтому плагины читают его как раньше.
     * При смене профиля прежний список убираем в «имя_profile_id» и достаём список нового
     * @returns {boolean} сменился ли профиль
     */
    swap(){
        let key   = this.field + '_profile'
        let blank = JSON.stringify(this.empty)
        let next  = (Account.Permit.access && Account.Permit.profile.id) || 0
        let prev  = Storage.get(key, '') + ''

        this.owner = next

        if(prev === next + '') return false

        // Хозяин неизвестен (первый запуск) или первый вход без сохранённого списка: то, что есть на устройстве, остаётся этому профилю
        let keep = prev === '' || (prev === '0' && !Storage.value(key + '_' + next))

        if(!keep){
            let list = Storage.get(key + '_' + next, blank)

            Storage.set(key + '_' + prev, Arrays.clone(Storage.get(this.field, blank)), true)

            // До записи: этот список не новый, отправлять его не нужно
            this.data   = Arrays.clone(list)
            this.loaded = true

            Storage.set(this.field, list)
            Storage.erase(key + '_' + next)
        }

        Storage.set(key, next, true)

        // Список профиля загрузить целиком и не ждать
        this.update_time = 0

        Storage.set('storage_' + this.field + '_update_time', 0, true)

        if(!keep){
            let to = Storage.get(this.field, blank)

            Lampa.Listener.send('worker_storage',{type:'insert', name:this.field, from:to, to})
        }

        return true
    }

    init(class_type){
        let timer_update
        let start_time = Date.now()

        this.class_type  = class_type

        let schedule = (time, full, nolisten)=>{
            clearTimeout(timer_update)

            timer_update = setTimeout(this.update.bind(this, full, nolisten), time)
        }

        this.swap()

        this.known()

        console.log('StorageWorker', this.field, 'start follow')

        Storage.listener.follow('change',(e)=>{
            if(this.field == e.name && this.ready() && Account.Permit.sync && Account.hasPremium()){
                try{
                    this.save(e.value)
                }
                catch(e){
                    console.log('StorageWorker',this.field,e.message)
                }
            }

            if(e.name == 'account'){
                schedule(this.swap() ? 100 : 5 * 1000, true)
            }
        })

        // При запуске профиль может определиться без события account
        Listener.follow('profile_check',()=>{
            if(this.swap()) schedule(100, true)
        })

        Socket.listener.follow('message',(e)=>{
            if(e.method == 'storage' && e.data.name == this.field){
                // Старая версия Lampa не сообщает профиль — узнаем у CUB
                if(!e.data.profile){
                    this.update_time = 0

                    return schedule(5 * 1000, false, true)
                }

                if(e.data.profile != this.owner) return

                try{
                    if(e.data.remove) this.removeFromSocket(e.data)
                    else this.updateFromSocket(e.data)
                }
                catch(e){
                    console.log('StorageWorker',this.field,e.message)
                }
            }
        })

        Socket.listener.follow('open',(e)=>{
            if(Date.now() - start_time > 1000 * 60 * 5){
                schedule(10 * 1000, false, true)
            }
        })

        this.update()
    }

    restrict(result){
        if(Arrays.isObject(result)){
            let keys = Arrays.getKeys(result)

            if(keys.length > this.limit){
                let remv = keys.slice(0, keys.length - this.limit)

                remv.forEach(k=>{
                    delete result[k]
                })
            }
        }
        else if(result.length > this.limit){
            result = result.slice(result.length - this.limit)
        }

        return result
    }

    parse(from, nolisten){
        let to = Storage.cache(this.field, this.limit, Arrays.clone(this.empty))

        this.filter(from, to)

        // До записи: иначе полученное с сервера считается новым и уходит обратно
        this.data = this.restrict(Arrays.clone(to))

        Storage.set(this.field, to, nolisten)

        Lampa.Listener.send('worker_storage',{type:'insert', name:this.field, from, to})
    }

    filter(from, to){
        from.forEach(a=>{
            if(to.indexOf(a) == -1) to.push(a)
        })
    }

    update(full, nolisten){
        if(Account.Permit.sync && Account.hasPremium() && Date.now() - this.update_time > 1000 * 60 * 9){
            let account = Account.Permit.account
            let owner   = this.owner

            this.update_time = Date.now()

            let all = full

            if(Storage.get('storage_'+this.field+'_update_time','0') + 1000 * 60 * 60 * 24 < Date.now()) all = true

            Cloud.load({name: this.field, type: this.class_type, full: all, profile: owner || account.profile.id},(data)=>{
                // Пока шёл запрос, сменили профиль
                if(owner !== this.owner) return

                try{
                    this.parse(data, nolisten)
                }
                catch(e){
                    console.log('StorageWorker',this.field,e.message)
                }

                Storage.set('storage_'+this.field+'_update_time',Date.now())

                this.loaded = true
            },(e)=>{
                console.log('StorageWorker', this.field, 'load error', e && e.decode_error || '')

                if(owner === this.owner) this.update_time = 0
            })
        }
    }

    removeFromSocket(data){
        Arrays.remove(this.data, data.value)

        let store = Storage.cache(this.field, this.limit, Arrays.clone(this.empty))

        Arrays.remove(store, data.value)

        Storage.set(this.field, store, true)
    }

    updateFromSocket(data){
        let from = [data.value]

        this.parse(from, true)
    }

    send(id,value){
        if(!Account.hasPremium()) return

        let key     = this.timerKey(id, value)
        let owner   = this.owner
        let account = this.account()

        clearTimeout(this.send_timers[key])

        let run = ()=>{
            // Вышли или вошли в другой аккаунт
            if(account !== this.account()){
                delete this.send_timers[key]

                return
            }

            let now = Date.now()

            if(now >= this.send_rate.reset){
                this.send_rate.count = 0
                this.send_rate.reset = now + 3000
            }

            // Запись идёт пачкой (cloud.js), а другим устройствам каждое изменение отдельно — не шлём слишком много сразу
            if(this.send_rate.count >= 50){
                this.send_timers[key] = setTimeout(run, this.send_rate.reset - now)

                return
            }

            delete this.send_timers[key]

            this.send_rate.count++

            console.log('StorageWorker','save:',this.field, id, value)

            let str = JSON.stringify(value)

            if(str && str.length < 10000){
                Socket.send('storage',{
                    params: {
                        id: id,
                        name: this.field,
                        value: value,
                        profile: owner
                    }
                })
            }
        }

        this.send_timers[key] = setTimeout(run, 2000)
    }

    account(){
        return Account.Permit.account.id || Account.Permit.account.email
    }

    /**
     * У значений списка нет id, поэтому ожидание отправки у каждого значения своё
     */
    timerKey(id, value){
        return this.owner + (id === null ? '_value_' + value : '_id_' + id)
    }

    sendRemove(id,value){
        let key = this.timerKey(id, value)

        // Ещё не отправленное добавление ушло бы после удаления и вернуло значение
        clearTimeout(this.send_timers[key])

        delete this.send_timers[key]

        let str = JSON.stringify(value)

        console.log('StorageWorker','remove:',this.field, id,value)

        if(str && str.length < 10000){
            Socket.send('storage',{
                params: {
                    id: id,
                    name: this.field,
                    value: value,
                    profile: this.owner,
                    remove: true
                }
            })
        }
    }

    sendClean(){
        for(let key in this.send_timers){
            if(key.indexOf(this.owner + '_') !== 0) continue

            clearTimeout(this.send_timers[key])

            delete this.send_timers[key]
        }

        Socket.send('storage',{
            params: {
                id: null,
                name: this.field,
                value: '',
                profile: this.owner,
                clean: true
            }
        })
    }

    save(value){
        let uniq = value.filter(a=>this.data.indexOf(a) == -1)

        uniq.forEach(val=>{
            this.data.push(val)

            this.send(null, val)
        })
    }

    remove(value){
        Arrays.remove(this.data, value)

        this.sendRemove(null, value)
    }

    clean(){
        this.data = []

        this.sendClean()
    }
}

class WorkerFilterID extends WorkerArray {
    ready(){
        return this.loaded
    }

    known(){}

    filter(from, to) {
        from.forEach(a=>{
            let find = to.find(b=>b.id == a.id)

            if(!find) to.push(a)
            else{
                to[to.indexOf(find)] = a
            }
        })
    }

    removeFromSocket(data){
        let find = this.data.find(a=>a.id == data.id)

        if(find) Arrays.remove(this.data, find)

        let store = Storage.cache(this.field, this.limit, Arrays.clone(this.empty))

        find = store.find(a=>a.id == data.id)

        if(find) Arrays.remove(store, find)

        Storage.set(this.field, store, true)
    }

    updateFromSocket(data){
        let from = [data.value]

        this.parse(from, true)
    }

    save(value){
        let uniq = []

        value.forEach(val=>{
            let find = this.data.find(a=>a.id == val.id)

            if(!find){
                this.data.push(typeof val == 'object' ? Arrays.clone(val) : val)

                uniq.push(val)
            } 
            else if(JSON.stringify(val) !== JSON.stringify(find)){
                this.data[this.data.indexOf(find)] = typeof val == 'object' ? Arrays.clone(val) : val
                
                uniq.push(val)
            }
        })

        uniq.forEach(val=>{
            this.send(val.id, val)
        })
    }

    remove(id){
        let find = this.data.find(a=>a.id == id)

        if(find) Arrays.remove(this.data, find)

        this.sendRemove(id, null)
    }
}

class WorkerObject extends WorkerArray {
    constructor(params){
        super(params)
        
        this.data  = {}
        this.empty = {}
    }

    ready(){
        return this.loaded
    }

    known(){}

    filter(from, to) {
        for(let id in from){
            to[id] = from[id]
        }
    }

    removeFromSocket(data){
        delete this.data[data.id]

        let store = Storage.cache(this.field, this.limit, Arrays.clone(this.empty))

        delete store[data.id]

        Storage.set(this.field, store, true)
    }

    updateFromSocket(data){
        let object = {}
            object[data.id] = data.value

        this.parse(object, true)
    }

    save(value){
        let uniq = []

        for(let id in value){
            let a = value[id]
            let b = this.data[id]

            if(!this.data[id]){
                this.data[id] = typeof a == 'object' ? Arrays.clone(a) : a

                uniq.push(id)
            }
            else{
                a = JSON.stringify(a)
                b = JSON.stringify(b)

                if(a !== b){
                    this.data[id] = typeof value[id] == 'object' ? Arrays.clone(value[id]) : value[id]

                    uniq.push(id)
                }
            }
        }

        uniq.forEach(id=>{
            this.send(id, value[id])
        })
    }

    remove(id){
        delete this.data[id]

        this.sendRemove(id, null)
    }

    clean(){
        this.data = {}

        this.sendClean()
    }
}

export default {
    //['string',0499383]
    array_string: WorkerArray,

    //[{'id':'049994',...}]
    array_object_id: WorkerFilterID,

    //{'id048994':{...}, ...}
    object_object: WorkerObject,

    //{'id399884':'string', ...}
    object_string: WorkerObject
}