import Storage from '../../../core/storage/storage'
import Level from './level'

let context

let frame_ms   = 1000 / 60 // кадр, под который подобраны коэффициенты сглаживания
let analyse_ms = 30        // анализ не чаще ~30 раз в секунду: БПФ в основном потоке, на слабой приставке это заметно

function now(){
    return window.performance && performance.now ? performance.now() : Date.now()
}

/**
 * Плавное приближение a к b. s*0.02 — доля пути за кадр 60 к/с (16.7 мс); dt — сколько прошло на самом деле.
 * Считаем по времени, а не по кадрам: на слабой приставке (15–20 к/с) нормализация реагирует так же быстро, как на мощной
 */
function smooth(a,b,s,dt){
    let part = Math.min(1, s * 0.02)

    return a + (b - a) * (1 - Math.pow(1 - part, (dt || frame_ms) / frame_ms))
}

function toDb(float){
    let db  = 20 * ( Math.log(float) / Math.log(10) )
        db  = Math.max(-48, Math.min(db, 0))

    return db
}

// Полоса речи для центра (M): три peaking-фильтра дают почти ровный провал 300–3500 Гц,
// бас (<150 Гц) и верх (>6 кГц) почти не трогаются. k — доля от силы подавления.
let voice_bands = [
    {freq: 400,  q: 1.4, k: 1},
    {freq: 1000, q: 1.4, k: 0.85},
    {freq: 2500, q: 1.4, k: 1}
]

// cut — усиление фильтров (дБ), side — во сколько раз поднять стороны (S)
let voice_steps = {
    low:    {cut: -4,  side: 1.25},
    medium: {cut: -7,  side: 1.5},
    hight:  {cut: -11, side: 1.8}
}

function gainNode(value){
    let node = context.createGain()

    node.gain.value = value

    return node
}

/**
 * Подавление голосов на стерео (mid/side).
 * M = (L+R)/2 — центр, где голоса и закадровый перевод; S = (L-R)/2 — то, что разнесено по сторонам.
 * M приглушаем только в полосе речи, S поднимаем, собираем обратно: L' = M'+S', R' = M'-S'.
 */
function VoiceChain(destination){
    let nodes = []

    function add(node){
        nodes.push(node)

        return node
    }

    // Вход сводим в стерео: 5.1 — по правилам speakers (центр поровну в L и R), моно — L = R
    let input = add(gainNode(1))

    try{
        input.channelCount          = 2
        input.channelCountMode      = 'explicit'
        input.channelInterpretation = 'speakers'
    }
    catch(e){}

    let splitter = add(context.createChannelSplitter(2))
    let merger   = add(context.createChannelMerger(2))
    let mid      = add(gainNode(0.5))
    let side     = add(gainNode(0.5))
    let invert_r = add(gainNode(-1))
    let invert_s = add(gainNode(-1))
    let out_l    = add(gainNode(1))
    let out_r    = add(gainNode(1))

    // На очень старых движках AudioParam обрезался до 0..1 — без отрицательного усиления mid/side не собрать
    if(invert_r.gain.value !== -1) throw new Error('negative gain not supported')

    let filters = voice_bands.map((band)=>{
        let filter = add(context.createBiquadFilter())

        try{
            filter.type = 'peaking'
        }
        catch(e){}

        // Старый webkitAudioContext: тип фильтра — числовая константа
        if(filter.type !== 'peaking'){
            if(typeof filter.PEAKING == 'number') filter.type = filter.PEAKING
            else throw new Error('peaking filter not supported')
        }

        filter.frequency.value = band.freq
        filter.Q.value         = band.q
        filter.gain.value      = 0

        return filter
    })

    input.connect(splitter)

    // M = 0.5 * (L + R)
    splitter.connect(mid, 0)
    splitter.connect(mid, 1)

    // S = 0.5 * (L - R)
    splitter.connect(side, 0)
    splitter.connect(invert_r, 1)
    invert_r.connect(side)

    let last = mid

    filters.forEach((filter)=>{
        last.connect(filter)

        last = filter
    })

    // L' = M' + S', R' = M' - S'
    last.connect(out_l)
    last.connect(out_r)

    side.connect(out_l)
    side.connect(invert_s)
    invert_s.connect(out_r)

    out_l.connect(merger, 0, 0)
    out_r.connect(merger, 0, 1)

    // Ограничитель: поднятые стороны не должны хрипеть на громких сценах.
    // Компрессор по спецификации всегда добавляет makeup gain — он зависит только от параметров
    // (одно ядро в Chrome / Firefox / Safari). При этих параметрах это +1.2 дБ ко всему звуку даже без сжатия
    // (замерено), и пик снова уходит за 0 дБ — поэтому после ограничителя убираем его обратно (trim = -1.2 дБ).
    // Поменяли параметры ограничителя — перемерь makeup и поправь trim.
    let output = merger

    if(typeof context.createDynamicsCompressor == 'function'){
        let limiter = add(context.createDynamicsCompressor())
        let trim    = add(gainNode(0.871))

        limiter.threshold.value = -3
        limiter.knee.value      = 3
        limiter.ratio.value     = 20
        limiter.attack.value    = 0.003
        limiter.release.value   = 0.25

        merger.connect(limiter)

        limiter.connect(trim)

        output = trim
    }

    output.connect(destination)

    // Измеритель для полоски: M до фильтров и S после усиления. Сколько убрали из M — считаем по АЧХ фильтров,
    // чтобы не держать третий анализатор. Анализатор без выхода всё равно обрабатывает звук (automatic pull)
    let meter_mid  = add(context.createAnalyser())
    let meter_side = add(context.createAnalyser())

    meter_mid.fftSize  = 2048
    meter_side.fftSize = 2048

    mid.connect(meter_mid)
    side.connect(meter_side)

    let meter_hz    = context.sampleRate / meter_mid.fftSize
    let meter_bins  = meter_mid.frequencyBinCount
    let meter_start = Math.max(1, Math.round(250 / meter_hz))
    let meter_end   = Math.min(meter_bins - 1, Math.round(4000 / meter_hz))
    let meter_size  = meter_end - meter_start + 1

    let data_mid   = new Float32Array(meter_bins)
    let data_side  = new Float32Array(meter_bins)
    let band_freq  = new Float32Array(meter_size)
    let band_mag   = new Float32Array(meter_size)
    let band_phase = new Float32Array(meter_size)
    let band_power = new Float32Array(meter_size) // |H(f)|² фильтров M — во сколько раз падает мощность
    let side_power = 1                            // во сколько раз поднята мощность S
    let meter      = {down: 0, up: 0}

    for(let i = 0; i < meter_size; i++) band_freq[i] = (meter_start + i) * meter_hz

    function response(step){
        let fallback = filters.some(filter=>typeof filter.getFrequencyResponse !== 'function')

        for(let i = 0; i < meter_size; i++) band_power[i] = fallback ? Math.pow(10, step.cut / 10) : 1

        if(fallback) return

        filters.forEach((filter)=>{
            filter.getFrequencyResponse(band_freq, band_mag, band_phase)

            for(let i = 0; i < meter_size; i++) band_power[i] *= band_mag[i] * band_mag[i]
        })
    }

    this.input = input

    this.strength = (name)=>{
        let step = voice_steps[name] || voice_steps.medium

        filters.forEach((filter, i)=>{
            filter.gain.value = step.cut * voice_bands[i].k
        })

        side.gain.value = 0.5 * step.side

        side_power = step.side * step.side

        response(step)
    }

    /**
     * Насколько изменён звук в полосе речи относительно входа: down — доля, убранная из голоса (центра),
     * up — доля, добавленная окружению (сторонам). Только голос — down на всю силу, только стороны — up, тишина — ноль.
     */
    this.meter = ()=>{
        meter_mid.getFloatFrequencyData(data_mid)
        meter_side.getFloatFrequencyData(data_side)

        let mid_in  = 0
        let mid_out = 0
        let side_out = 0

        for(let i = 0; i < meter_size; i++){
            let power = Math.pow(10, data_mid[meter_start + i] / 10)

            mid_in   += power
            mid_out  += power * band_power[i]
            side_out += Math.pow(10, data_side[meter_start + i] / 10)
        }

        let side_in = side_out / side_power
        let total   = mid_in + side_in

        // Тишина (ниже -100 дБ на полосу) — показывать нечего
        if(!(total > 1e-10)){
            meter.down = 0
            meter.up   = 0
        }
        else{
            meter.down = 1 - Math.sqrt(Math.max(0, total - (mid_in - mid_out)) / total)
            meter.up   = Math.sqrt((total + (side_out - side_in)) / total) - 1
        }

        return meter
    }

    this.destroy = ()=>{
        nodes.forEach((node)=>{
            node.disconnect()
        })
    }
}

// Порог выше уровня диалогов (в фильмах около -27..-24 дБ): сжимаются взрывы и громкая музыка.
// trim снимает встроенный makeup gain компрессора (замерено: +5.31 / +9.11 / +12.39 дБ) и оставляет
// звук ниже порога громче на 0 / +2 / +4 дБ. Поменяли threshold / ratio / knee — перемерь makeup и пересчитай trim.
// boost — сколько в итоге добавлено звуку ниже порога (дБ), для полоски.
let loud_steps = {
    low:    {threshold: -24, ratio: 2,  trim: 0.5426, boost: 0}, // -5.31 дБ
    medium: {threshold: -26, ratio: 4,  trim: 0.4411, boost: 2}, // -7.11 дБ
    hight:  {threshold: -28, ratio: 10, trim: 0.3806, boost: 4}  // -8.39 дБ
}

/**
 * Подавление громких звуков (ночной режим): компрессор + trim
 */
function LoudChain(destination){
    if(typeof context.createDynamicsCompressor !== 'function') throw new Error('compressor not supported')

    let compressor = context.createDynamicsCompressor()
    let trim       = gainNode(1)

    compressor.knee.value    = 12
    compressor.attack.value  = 0.005
    compressor.release.value = 0.4

    compressor.connect(trim)

    trim.connect(destination)

    let boost = 0
    let meter = {down: 0, up: 0}

    this.input = compressor

    this.strength = (name)=>{
        let step = loud_steps[name] || loud_steps.medium

        compressor.threshold.value = step.threshold
        compressor.ratio.value     = step.ratio

        trim.gain.value = step.trim

        boost = step.boost
    }

    /**
     * Итоговое изменение громкости: сжатие компрессора (reduction, дБ, <= 0) плюс подъём тихого.
     * reduction в старом webkit — AudioParam, в новых движках — число; нет его — показываем только подъём
     */
    this.meter = ()=>{
        let reduction = compressor.reduction

        if(reduction && typeof reduction == 'object') reduction = reduction.value

        reduction = parseFloat(reduction) || 0

        let gain = Math.pow(10, (reduction + boost) / 20)

        meter.down = 1 - gain
        meter.up   = gain - 1

        return meter
    }

    this.destroy = ()=>{
        compressor.disconnect()
        trim.disconnect()
    }
}

// Присеты со своей цепочкой: как создать и где хранится сила
let presets = {
    voice: {
        create: (destination)=> new VoiceChain(destination),
        storage: 'player_normalization_voice'
    },
    loud: {
        create: (destination)=> new LoudChain(destination),
        storage: 'player_normalization_loud'
    }
}

function Source(video, id){
	let source   = context.createMediaElementSource(video)
    let analyser = context.createAnalyser()
    let volume   = context.createGain()
    let destroy  = false
    let display  = true

    let draw_html    = $('<div class="normalization"><canvas></canvas></div>')
    let draw_canvas  = draw_html.find('canvas')[0]
    let draw_context = draw_canvas.getContext("2d")

    draw_canvas.width  = 5
    draw_canvas.height = Math.round(window.innerHeight * 0.26)

    try{
        analyser.fftSize = 2048 * 4

        console.log('Player','normalization fftSize 2048 * 4')
    }
    catch(e){
        try{
            analyser.fftSize = 2048 * 2

            console.log('Player','normalization fftSize 2048 * 2')
        }
        catch(e){
            analyser.fftSize = 2048

            console.log('Player','normalization fftSize 2048')
        }
    }

    // Сглаживание спектра применяется на каждый вызов: было 0.8 на кадр 60 к/с, вызовов теперь меньше — пересчитываем на тот же интервал
    analyser.smoothingTimeConstant = Math.pow(0.8, analyse_ms / frame_ms)

    let frequencyData = new Uint8Array(analyser.frequencyBinCount)

    let midFreqRange  = { start: 1300, end: 4000 } // Средние частоты
    let highFreqRange = { start: 4000, end: 8000 } // Высокие частоты

    function calculateRMS(range) {
        let startIndex = Math.floor(range.start * analyser.frequencyBinCount / (context.sampleRate / 2))
        let endIndex   = Math.floor(range.end * analyser.frequencyBinCount / (context.sampleRate / 2))

        startIndex = Math.max(0, Math.min(startIndex, frequencyData.length - 1))
        endIndex   = Math.max(0, Math.min(endIndex, frequencyData.length - 1))
    
        let total = 0
        let count = 0
    
        for (let i = startIndex; i <= endIndex; i++) {
            let value = frequencyData[i]

            total += value * value

            count++
        }
    
        return count > 0 ? Math.sqrt(total / count) : 0
    }

    analyser.gain_smooth = 1

    //подключаем анализ
    source.connect(analyser)

    //подключаем регулятор звука
    analyser.connect(volume)

    let preset = 'normal'
    let level  = null // общая громкость, null — не поддерживается

    try{
        level = new Level(context, id)

        level.preset(Storage.get('player_normalization_preset','normal'))
    }
    catch(e){
        console.log('Player','normalization level error:', e.message)
    }

    // Куда отдают звук обычная нормализация и присеты
    let destination = level ? level.input : context.destination

    //подключаем к выходу
    volume.connect(destination)

    let chains = {}  // созданные цепочки присетов; null — не поддерживается
    let chain  = null // активная цепочка, null — обычная нормализация
    let step   = ''
    let bar_down = 0  // сглаженная полоска присета
    let bar_up   = 0
    let bar_down_px = 0 // нарисованная полоска в пикселях — без изменений не перерисовываем
    let bar_up_px   = 0
    let last_time   = 0

    // Усиление меняем плавно в аудиопотоке (setTargetAtTime): запись gain.value каждый кадр — ступенька,
    // в Chrome с 66 версии без сглаживания, это слышно как треск («молния»), на медленной приставке ступеньки крупнее.
    // В старых движках (нет baseLatency) .value сглаживается самим движком, а события автоматизации там могут копиться — оставляем .value
    let gain_ramp   = typeof volume.gain.setTargetAtTime == 'function' && typeof context.baseLatency == 'number'
    let gain_target = 1

    function setGain(value, force){
        if(!force && Math.abs(value - gain_target) < 0.002) return

        gain_target = value

        if(gain_ramp) volume.gain.setTargetAtTime(value, context.currentTime, 0.025)
        else volume.gain.value = value
    }

    /**
     * Полоска справа: красная вниз от середины — звук убавлен, синяя вверх — прибавлен (доли 0..1 от половины высоты)
     */
    function drawBar(down, up){
        let half = draw_canvas.height / 2

        down = Math.round(half * Math.min(1, Math.max(0, down)))
        up   = Math.round(half * Math.min(1, Math.max(0, up)))

        if(down === bar_down_px && up === bar_up_px) return

        bar_down_px = down
        bar_up_px   = up

        draw_context.clearRect(0, 0, draw_canvas.width, draw_canvas.height)

        draw_context.fillStyle = 'rgba(251,91,91,1)'

        draw_context.fillRect(0, half, draw_canvas.width, down)

        draw_context.fillStyle = 'rgba(91,213,251,1)'

        draw_context.fillRect(0, half - up, draw_canvas.width, up)
    }

    function clearBar(){
        bar_down_px = 0
        bar_up_px   = 0

        draw_context.clearRect(0, 0, draw_canvas.width, draw_canvas.height)
    }

    /**
     * Переключить присет: обычная нормализация (volume → выход) или цепочка присета (volume → chain.input).
     * Цепочка создаётся при первом включении и живёт до закрытия плеера.
     */
    function applyPreset(name){
        preset = name

        let config = presets[name]

        if(config && typeof chains[name] == 'undefined'){
            try{
                chains[name] = config.create(destination)
            }
            catch(e){
                chains[name] = null

                console.log('Player','normalization ' + name + ' preset error:', e.message)
            }
        }

        chain = config ? chains[name] : null
        step  = ''

        bar_down = 0
        bar_up   = 0

        volume.disconnect()

        clearBar()

        // Обычная нормализация в режимах присетов выключена: она смотрит на полосу речи и убавляла бы весь звук
        // (с голосами — вместе с окружением, с компрессором — сжимала бы дважды)
        if(chain) setGain(1, true)

        volume.connect(chain ? chain.input : destination)
    }

    $('body').append(draw_html)

    function update(){
        if(!destroy) requestAnimationFrame(update)

        let time = now()
        let dt   = time - last_time

        if(dt < analyse_ms) return

        last_time = time

        // Общая громкость меняется медленно, ей нужно настоящее время: при редких кадрах замер отставал бы
        let level_dt = Math.min(dt, 1000)

        // После паузы вкладки / долгого кадра не прыгаем на весь путь сразу
        dt = Math.min(dt, 250)

        let preset_st = Storage.get('player_normalization_preset','normal')

        if(preset_st !== preset) applyPreset(preset_st)

        if(level){
            level.preset(preset_st)
            level.mode(Storage.get('player_normalization_level','auto'))
            level.update(level_dt)
        }

        if(chain){
            let st_st = Storage.get(presets[preset].storage,'medium')

            if(st_st !== step){
                step = st_st

                chain.strength(st_st)
            }

            // Анализ только когда полоска видна
            if(display){
                let meter = chain.meter()

                bar_down = smooth(bar_down, meter.down, 20, dt)
                bar_up   = smooth(bar_up, meter.up, 20, dt)

                drawBar(bar_down, bar_up)
            }

            return
        }

        analyser.getByteFrequencyData(frequencyData)

        let rms_mid  = calculateRMS(midFreqRange)
        let rms_high = calculateRMS(highFreqRange)

        let db_mid  = toDb(rms_mid / 255)
        let db_high = toDb(rms_high / 255)

        let sm_st = Storage.get('player_normalization_smooth','medium')
        let pw_st = Storage.get('player_normalization_power','hight')
        let tp_st = Storage.get('player_normalization_type', 'all')

        let pw_am = pw_st == 'hight' ? 1 : pw_st == 'medium' ? 0.7 : 0.35

        let gain = Math.max(0.0, Math.min(2, (db_mid + db_high) / 2 / -24))

        analyser.gain_smooth = sm_st == 'none' ? gain : smooth(analyser.gain_smooth, gain, sm_st == 'hight' ? 45 : sm_st == 'medium' ? 20 : 5, dt)

        let vol = pw_st == 'none' ? 1 : (1 + (analyser.gain_smooth - 1) * pw_am)

        setGain(tp_st == 'all' ? vol : tp_st == 'up' ? Math.max(1, vol) : Math.min(1, vol))

        if(display) drawBar(1 - gain_target, gain_target - 1)
    }

    update()

    this.visible = (status)=>{
        display  = status

        draw_html.toggleClass('normalization--visible',status)
    }

    /**
     * Сколько добавляет общая громкость, дБ
     */
    this.boost = ()=> level ? level.boost() : 0

    this.destroy = ()=>{
        volume.disconnect()
        analyser.disconnect()
        source.disconnect()

        for(let name in chains){
            if(chains[name]) chains[name].destroy()
        }

        if(level) level.destroy()

        chains = {}
        chain  = null

        destroy = true

        draw_html.remove()
    }
}

function Normalization(params = {}){
    if(!context){
        let classContext = window.AudioContext || window.webkitAudioContext

        // 'playback' — аудиобуфер побольше (в Chrome ~20 мс вместо минимального аппаратного): слабые приставки
        // успевают его заполнять, без этого звук рвётся и трещит. Для видео лишние ~10–20 мс задержки незаметны.
        // Старый webkitAudioContext с аргументом пытается создать офлайн-контекст и бросает ошибку — тогда без параметров
        try{
            context = new classContext({latencyHint: 'playback'})
        }
        catch(e){}

        if(!context || typeof context.createMediaElementSource !== 'function') context = new classContext()

        console.log('Player','normalization latency', context.baseLatency, 'sample rate', context.sampleRate)
    }

    let source

    /**
     * @param {HTMLVideoElement} video
     * @param {string} id - фильм / сериал, для которого запоминается громкость
     */
    this.attach = (video, id)=>{
        if(!source) source = new Source(video, id)
    }

    this.boost = ()=> source ? source.boost() : 0

    this.visible = (status)=>{
        if(source) source.visible(status)
    }

    this.destroy = ()=>{
        if(source) source.destroy()

        source = null
    }
}

export default Normalization