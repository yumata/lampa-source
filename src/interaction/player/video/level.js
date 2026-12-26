import Storage from '../../../core/storage/storage'

let target     = -18  // к какой громкости вести: среднее по блокам, для речи это около -16 LUFS
let max_boost  = 12   // дБ, больше не поднимаем: ограничитель начнёт сильно давить громкие сцены
let speed_up   = 1.5  // дБ в секунду
let speed_down = 4

let gate_abs   = -50  // тише — тишина и фон, в замер не идёт
let gate_rel   = 10   // и всё, что тише среднего на столько дБ
let block_time = 0.4  // секунд, как в BS.1770
let need_first = 5    // секунд звука до первой оценки
let need_full  = 20   // секунд звука, после которых разрешён весь max_boost
let history    = 900  // секунд: старое постепенно забывается
let peak_over  = 10   // дБ: всё, что громче среднего сильнее, в расчёте порога считаем как среднее + 10

// Долгая громкая сцена при большом подъёме упрётся в ограничитель — на это время подъём убавляем
let recent_time = 10  // секунд
let recent_over = 6   // дБ над целью

let memory_name = 'player_loudness'
let memory_max  = 300
let memory_seed = 30  // запомненный уровень весит как столько секунд звука
let memory_need = 30  // меньше прослушали — не запоминаем

/**
 * Накопленная громкость: гистограмма блоков с шагом 0.5 дБ, память не растёт с длиной фильма
 */
function Loudness(){
    let step  = 0.5
    let bins  = []
    let total = 0
    let recent = null // громкость последних секунд

    this.reset = ()=>{
        for(let i = 0; i <= -gate_abs / step; i++) bins[i] = 0

        total  = 0
        recent = null
    }

    /**
     * @param {number} db - громкость блока, LUFS
     * @param {number} seconds - длительность
     */
    this.add = (db, seconds)=>{
        if(!(db > gate_abs)) return false

        if(total + seconds > history){
            let k = Math.max(0, history - seconds) / total

            for(let i = 0; i < bins.length; i++) bins[i] *= k

            total *= k
        }

        bins[Math.round((Math.min(0, db) - gate_abs) / step)] += seconds

        total += seconds

        recent = recent === null ? db : recent + (db - recent) * (1 - Math.exp(-seconds / recent_time))

        return true
    }

    this.recent = ()=> recent

    this.seconds = ()=> total

    /**
     * Порог считаем по мощности (как BS.1770), но взрывы урезаем: иначе один взрыв в начале фильма поднимет порог
     * выше речи. Итог — среднее в дБ, оно остаётся около громкости речи
     */
    this.value = ()=>{
        if(!total) return null

        let mean  = 0
        let power = 0

        for(let i = 0; i < bins.length; i++) mean += (gate_abs + i * step) * bins[i] / total

        for(let i = 0; i < bins.length; i++) power += bins[i] * Math.pow(10, Math.min(gate_abs + i * step, mean + peak_over) / 10)

        let gate = 10 * Math.log(power / total) / Math.LN10 - gate_rel
        let sum  = 0
        let time = 0

        for(let i = 0; i < bins.length; i++){
            let db = gate_abs + i * step

            if(db < gate) continue

            sum  += db * bins[i]
            time += bins[i]
        }

        return sum / time
    }

    this.reset()
}

/**
 * Нужное усиление (дБ) по накопленной громкости; null — данных ещё мало
 */
function boostFor(loudness){
    let seconds = loudness.seconds()

    if(seconds < need_first) return null

    // Пока звука мало, оценка грубая (тихое вступление) — полный подъём сразу не даём
    let limit = max_boost * Math.min(1, seconds / need_full)

    return Math.max(0, Math.min(limit, target - loudness.value(), target + recent_over - loudness.recent()))
}

/**
 * Общая громкость: стоит последней, после обычной нормализации и присетов, и мерит уже их результат.
 * input → [усиление → ограничитель] → выход. Выключено — input сразу на выход.
 * @param {AudioContext} context
 * @param {string} id - фильм / сериал, для которого запоминаем громкость; пусто — не запоминаем
 */
function Level(context, id){
    if(typeof context.createDynamicsCompressor !== 'function') throw new Error('compressor not supported')

    let nodes = []

    function add(node){
        nodes.push(node)

        return node
    }

    function filterNode(type, freq){
        let filter = add(context.createBiquadFilter())

        try{
            filter.type = type
        }
        catch(e){}

        // Старый webkitAudioContext: тип фильтра — числовая константа
        if(filter.type !== type){
            let old = filter[type.toUpperCase()]

            if(typeof old == 'number') filter.type = old
            else throw new Error(type + ' filter not supported')
        }

        filter.frequency.value = freq

        return filter
    }

    let input   = add(context.createGain())
    let boost   = add(context.createGain())
    let limiter = add(context.createDynamicsCompressor())
    let trim    = add(context.createGain())

    // Те же параметры и trim, что у ограничителя в VoiceChain: trim снимает встроенный makeup gain (+1.2 дБ)
    limiter.threshold.value = -3
    limiter.knee.value      = 3
    limiter.ratio.value     = 20
    limiter.attack.value    = 0.003
    limiter.release.value   = 0.25
    trim.gain.value         = 0.871

    boost.connect(limiter)
    limiter.connect(trim)
    trim.connect(context.destination)

    // Замер: сводим в стерео, как на выходе, K-взвешивание (BS.1770) двумя фильтрами, дальше только форма волны — без БПФ
    let meter = add(context.createGain())

    try{
        meter.channelCount          = 2
        meter.channelCountMode      = 'explicit'
        meter.channelInterpretation = 'speakers'
    }
    catch(e){}

    let shelf    = filterNode('highshelf', 1500)
    let highpass = filterNode('highpass', 38)
    let splitter = add(context.createChannelSplitter(2))

    shelf.gain.value = 4
    highpass.Q.value = -6 // у highpass добротность в дБ: 0.5

    meter.connect(shelf)
    shelf.connect(highpass)
    highpass.connect(splitter)

    let analysers = [0,1].map((channel)=>{
        let analyser = add(context.createAnalyser())

        // Старые движки не принимают больше 2048
        try{
            analyser.fftSize = 8192
        }
        catch(e){
            analyser.fftSize = 2048
        }

        splitter.connect(analyser, channel)

        return analyser
    })

    let size   = analysers[0].fftSize
    let window_time = size / context.sampleRate
    let floats = typeof analysers[0].getFloatTimeDomainData == 'function'
    let data   = floats ? new Float32Array(size) : new Uint8Array(size)

    let loudness = new Loudness()
    let mode     = 'none'
    let preset   = ''
    let current  = 0 // усиление сейчас, дБ
    let applied  = 0
    let heard    = 0 // секунд звука в этом просмотре, без запомненного
    let saved    = 0

    let read_time   = 0 // прошло с последнего чтения
    let block_power = 0
    let block_reads = 0
    let block_sum   = 0 // прошло с начала блока

    // Почему не всегда setTargetAtTime — см. gain_ramp в normalization.js
    let ramp = typeof boost.gain.setTargetAtTime == 'function' && typeof context.baseLatency == 'number'

    function setBoost(db){
        current = db

        if(db === applied || (Math.abs(db - applied) < 0.05 && db !== 0)) return

        applied = db

        let value = Math.pow(10, db / 20)

        if(ramp) boost.gain.setTargetAtTime(value, context.currentTime, 0.1)
        else boost.gain.value = value
    }

    /**
     * Мощность последнего окна, сумма каналов
     */
    function readPower(){
        let power = 0

        analysers.forEach((analyser)=>{
            let sum = 0

            if(floats){
                analyser.getFloatTimeDomainData(data)

                for(let i = 0; i < size; i++) sum += data[i] * data[i]
            }
            else{
                analyser.getByteTimeDomainData(data)

                for(let i = 0; i < size; i++){
                    let value = (data[i] - 127.5) / 128

                    sum += value * value
                }
            }

            power += sum / size
        })

        return power
    }

    function measure(seconds){
        read_time += seconds
        block_sum += seconds

        if(read_time < window_time) return

        read_time = 0

        block_power += readPower()
        block_reads++

        if(block_sum < block_time) return

        let db = -0.691 + 10 * Math.log(block_power / block_reads + 1e-10) / Math.LN10

        if(loudness.add(db, block_sum)) heard += block_sum

        block_power = 0
        block_reads = 0
        block_sum   = 0

        // Телевизор могут выключить без закрытия плеера — запоминаем и по ходу
        if(heard - saved > (saved ? 300 : 60)) save()
    }

    function save(){
        if(!id || heard < memory_need || heard === saved) return

        saved = heard

        let list = Storage.cache(memory_name, memory_max, {})

        // Свежие в конец: Storage.cache удаляет с начала
        delete list[id]

        list[id] = {db: Math.round(loudness.value() * 10) / 10, preset}

        Storage.set(memory_name, list, true)
    }

    this.input = input

    /**
     * Сменился режим нормализации — прежний замер к новому звуку не относится
     */
    this.preset = (name)=>{
        if(name === preset) return

        save()

        preset = name
        heard  = 0
        saved  = 0

        loudness.reset()

        let memory = id ? Storage.cache(memory_name, memory_max, {})[id] : null

        if(memory && memory.preset === preset && typeof memory.db == 'number') loudness.add(memory.db, memory_seed)
    }

    /**
     * @param {string|number} value - none | auto | 3 | 6 | 9 | 12
     */
    this.mode = (value)=>{
        if(value === mode) return

        let enabled = value !== 'none'

        // Маршрут меняем только при включении / выключении
        if(enabled !== (mode !== 'none')){
            input.disconnect()

            if(enabled){
                input.connect(boost)
                input.connect(meter)
            }
            else input.connect(context.destination)
        }

        // Включили авто с уже известной громкостью (следующая серия) — сразу нужный уровень, без разгона
        if(value == 'auto' && mode == 'none') setBoost(boostFor(loudness) || 0)
        else if(value != 'auto') setBoost(enabled ? Math.max(0, Math.min(max_boost, parseFloat(value) || 0)) : 0)

        mode = value
    }

    /**
     * @param {number} dt - прошло миллисекунд
     */
    this.update = (dt)=>{
        if(mode === 'none') return

        let seconds = dt / 1000

        measure(seconds)

        if(mode !== 'auto') return

        let need = boostFor(loudness)

        if(need === null) return

        setBoost(need > current ? Math.min(need, current + speed_up * seconds) : Math.max(need, current - speed_down * seconds))
    }

    /**
     * Усиление сейчас, дБ
     */
    this.boost = ()=> current

    this.destroy = ()=>{
        save()

        nodes.forEach((node)=>{
            node.disconnect()
        })
    }

    input.connect(context.destination)
}

export {Loudness, boostFor}

export default Level
