import Blur from './blur'

var canvas = document.createElement('canvas'),
	ctx    = canvas.getContext('2d', {willReadFrequently: true})

canvas.width  = 30
canvas.height = 17

var canvas_poster = document.createElement('canvas'),
	ctx_poster    = canvas_poster.getContext('2d')

function extract(img_data){
    let data   = img_data.data,
		colors = []

    for(var i = 0, n = data.length; i < n; i += 4) {
        colors.push([data[i],data[i + 1],data[i + 2]])
    }

	return colors
}

function palette(palette){
    var colors = {
        bright: [0,0,0],
        average: [127,127,127],
        dark: [255,255,255]
    }

    var ar = 0,ag = 0,ab = 0,at = palette.length
    var bg = 0,dk = 765

    for (var i = 0; i < palette.length; i++) {
        var p = palette[i],
            a = p[0] + p[1] + p[2]

        ar+= p[0]
        ag+= p[1]
        ab+= p[2]

        if(a > bg){
            bg = a;

            colors.bright = p
        }

        if(a < dk){
            dk = a;

            colors.dark = p
        }
    }

    colors.average = [Math.round(ar/at),Math.round(ag/at),Math.round(ab/at)]

    return colors
}

function rgba(c,o = 1){
    return 'rgba('+c.join(',')+','+o+')';
}

function tone(c, o = 1, s = 30, l = 80){
    let hls = rgbToHsl(c[0],c[1],c[2])
    let rgb = hslToRgb(hls[0],Math.min(s,hls[1]),l)

    return rgba(rgb, o)
}

/**
 * Converts an RGB color value to HSL.
 *
 * @param   {number}  r       The red color value
 * @param   {number}  g       The green color value
 * @param   {number}  b       The blue color value
 * @return  {Array}           The HSL representation
 */
function rgbToHsl(r, g, b){
    let rabs, gabs, babs, rr, gg, bb, h, s, v, diff, diffc, percentRoundFn;
    rabs = r / 255;
    gabs = g / 255;
    babs = b / 255;
    v = Math.max(rabs, gabs, babs),
    diff = v - Math.min(rabs, gabs, babs);
    diffc = c => (v - c) / 6 / diff + 1 / 2;
    percentRoundFn = num => Math.round(num * 100) / 100;
    if (diff == 0) {
        h = s = 0;
    } else {
        s = diff / v;
        rr = diffc(rabs);
        gg = diffc(gabs);
        bb = diffc(babs);

        if (rabs === v) {
            h = bb - gg;
        } else if (gabs === v) {
            h = (1 / 3) + rr - bb;
        } else if (babs === v) {
            h = (2 / 3) + gg - rr;
        }
        if (h < 0) {
            h += 1;
        }else if (h > 1) {
            h -= 1;
        }
    }

    return [Math.round(h * 360), percentRoundFn(s * 100), percentRoundFn(v * 100)]
}

/**
 * Converts an HSL color value to RGB.
 *
 * @param   {number}  h       The hue
 * @param   {number}  s       The saturation
 * @param   {number}  l       The lightness
 * @return  {Array}           The RGB representation
 */
 function hslToRgb(h, s, l){
    s /= 100;
    l /= 100;

    var C   = (1 - Math.abs(2 * l - 1)) * s;
    var hue = h / 60;
    var X   = C * (1 - Math.abs(hue % 2 - 1));

    var r = 0,
        g = 0,
        b = 0;

    if (hue >= 0 && hue < 1) {
        r = C;
        g = X;
    } else if (hue >= 1 && hue < 2) {
        r = X;
        g = C;
    } else if (hue >= 2 && hue < 3) {
        g = C;
        b = X;
    } else if(hue >= 3 && hue < 4) {
        g = X;
        b = C;
    } else if (hue >= 4 && hue < 5) {
        r = X;
        b = C;
    } else {
        r = C;
        b = X;
    }
    var m = l - C / 2;

    r += m;
    g += m;
    b += m;
    r *= 255.0;
    g *= 255.0;
    b *= 255.0;

    return [Math.round(r), Math.round(g), Math.round(b)];

}

function reset(width, height){
    canvas.width  = width
    canvas.height = height
}

/**
 * Уменьшенная копия картинки в обычной памяти. Большая картинка декодируется один раз,
 * а палитра и размытие берутся из копии без чтения из видеопамяти (willReadFrequently, старые браузеры его не замечают)
 * @returns {HTMLCanvasElement|null}
 */
function thumb(img, width = 200, height = 130){
    let small     = document.createElement('canvas'),
        small_ctx = small.getContext('2d', {willReadFrequently: true})

    if(!small_ctx || !img.width || !img.height) return null

    small.width  = width
    small.height = height

    let ratio = Math.max(width / img.width, height / img.height)

    let nw = img.width * ratio,
        nh = img.height * ratio

    try{
        small_ctx.drawImage(img, -(nw - width) / 2, -(nh - height) / 2, nw, nh)
    }
    catch(e){
        return null
    }

    return small
}

function get(img){
    reset(30,17)

    let ratio = Math.max(canvas.width / img.width, canvas.height / img.height)
	let nw = img.width * ratio,
		nh = img.height * ratio

	ctx.drawImage(img, -(nw-canvas.width) / 2, -(nh-canvas.height) / 2, nw, nh)

	return extract(ctx.getImageData(0, 0, canvas.width, canvas.height))
}

/**
 * Копия canvas — вместо toDataURL() → Image: картинку из data URL не нужно декодировать,
 * и она не бывает «битой» (на ТВ toDataURL может вернуть 'data:,')
 * @returns {HTMLCanvasElement|null}
 */
function snapshot(source){
    try{
        let copy     = document.createElement('canvas')
        let copy_ctx = copy.getContext('2d')

        if(!copy_ctx) return null

        copy.width  = source.width
        copy.height = source.height

        copy_ctx.drawImage(source, 0, 0)

        return copy
    }
    catch(e){
        return null
    }
}

/**
 * Размыть картинку. В callback приходит Image (как раньше — Color.blur доступен плагинам как Lampa.Color).
 * Теперь callback вызывается после onload/onerror картинки, а не по таймеру
 */
function blur(img, callback){
    blurCanvas(img, (result)=>{
        let nimg = new Image()
        let done = false

        let finish = ()=>{
            if(done) return

            done = true

            callback(nimg)
        }

        nimg.onload  = finish
        nimg.onerror = finish

        try{
            if(result) nimg.src = result.toDataURL()
            else finish()
        }
        catch(e){
            finish()
        }

        setTimeout(finish, 2000)
    })
}

/**
 * Размыть картинку. В callback приходит canvas с результатом или null
 */
function blurCanvas(img, callback){
    // Свой canvas на каждый вызов: размытие идёт в воркере асинхронно,
    // а общий canvas за это время может переразмерить get() следующей картинки
    let blur_canvas = document.createElement('canvas'),
        blur_ctx    = blur_canvas.getContext('2d', {willReadFrequently: true})

    if(!blur_ctx || !img.width || !img.height) return setTimeout(()=>callback(null), 100)

    blur_canvas.width  = 200
    blur_canvas.height = 130

    let ratio = Math.max(blur_canvas.width / img.width, blur_canvas.height / img.height)

    let nw = img.width * ratio,
		nh = img.height * ratio

    try{
        blur_ctx.drawImage(img, -(nw-blur_canvas.width) / 2, -(nh-blur_canvas.height) / 2, nw, nh)
    }
    catch(e){
        return setTimeout(()=>callback(null), 100)
    }

    Blur.canvasRGB(blur_canvas, 0, 0, blur_canvas.width, blur_canvas.height, 80,()=>{
        setTimeout(()=>{
            callback(blur_canvas)
        },100)
    })
}

function getImg(callback){
    let im = new Image()

    try{
        im.src = canvas_poster.toDataURL()
    }
    catch(e){}

    setTimeout(()=>{
        callback(im)
    },100)
}

function blurPoster(img, w, h, callback){
    canvas_poster.width  = w
    canvas_poster.height = h

    let ratio = Math.max(canvas_poster.width / img.width, canvas_poster.height / img.height)

    let nw = img.width * ratio,
		nh = img.height * ratio

    setTimeout(()=>{
    
        ctx_poster.drawImage(img, -(nw-canvas_poster.width) / 2, -(nh-canvas_poster.height) / 2, nw, nh)
        
        Blur.canvasRGB(canvas_poster, 0, 0, canvas_poster.width, canvas_poster.height, 50,()=>{
            
            let gradient = ctx_poster.createLinearGradient(0, 0, 0, canvas_poster.height)
                gradient.addColorStop(0.5, 'rgba(0, 0, 0, 1)')
                gradient.addColorStop(0.6, 'rgba(0, 0, 0, 0)')
                gradient.addColorStop(1, 'rgba(0, 0, 0, 1)')

            ctx_poster.globalCompositeOperation = 'destination-out'
            ctx_poster.fillStyle = gradient
            ctx_poster.fillRect(0, 0, canvas_poster.width, canvas_poster.height)
            ctx_poster.globalCompositeOperation = 'source-over'

            
            let blurred = snapshot(canvas_poster)

            setTimeout(()=>{
                canvas_poster.width  = w
                canvas_poster.height = h

                ctx_poster.drawImage(img, -(nw-canvas_poster.width) / 2, -(nh-canvas_poster.height) / 2, nw, nh)

                let gradient = ctx_poster.createLinearGradient(0, 0, 0, canvas_poster.height)
                    gradient.addColorStop(0, 'rgba(0, 0, 0, 1)')
                    gradient.addColorStop(0.6, 'rgba(0, 0, 0, 1)')
                    gradient.addColorStop(0.65, 'rgba(0, 0, 0, 0)')
                    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')

                ctx_poster.globalCompositeOperation = 'destination-in'
                ctx_poster.fillStyle = gradient
                ctx_poster.fillRect(0, 0, canvas_poster.width, canvas_poster.height)
                ctx_poster.globalCompositeOperation = 'source-over'

                if(blurred){
                    try{
                        ctx_poster.drawImage(blurred, 0, 0)
                    }
                    catch(e){}
                }

                getImg(callback)
            },100)
        })
    },100)
}

function rgbToHex(r, g, b) {
    return "#" + (1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1);
}

function circlePattern(size = 20) {
    var w = 200;
    var h = 200;

    reset(w, h)

    var r = size / 2;

    for (var y = 0; y < h; y += size) {
        var offset = (y / size) % 2 ? r : 0;

        for (var x = 0; x < w; x += size) {

            ctx.beginPath();
            ctx.arc(x + r + offset, y + r, r, 0, Math.PI * 2);

            ctx.fillStyle = Math.random() > 0.5 ? '#000' : '#fff';
            ctx.fill();
        }
    }

    return canvas.toDataURL();
}

export default {
    get,
    thumb,
    extract,
    palette,
    rgba,
    blur,
    blurCanvas,
    tone,
    rgbToHsl,
    rgbToHex,
    hslToRgb,
    blurPoster,
    circlePattern
}