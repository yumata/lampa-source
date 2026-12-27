// webOS supplies text after system speech recognition. No audio capture.
export function searchText(raw){
    function decode(data){
        if(typeof data !== 'string') return data
        if(data.length > 4096) return null
        try { return JSON.parse(data) } catch(e) { return null }
    }

    let event = decode(raw)
    if(!event) return ''
    let params = decode(event.params) || event
    let value = params.contentTarget || params.target || params
    let intent = decode(value)
    let text = ''
    if(typeof value === 'string' && /^q=/.test(value) && value.length < 1024){
        try { text = decodeURIComponent(value.slice(2).split('&')[0].replace(/\+/g,' ')) }
        catch(e){ return '' }
    }
    else if(intent && (intent.intent === 'SearchContent' || intent.intent === 'PlayContent')){
        text = intent.intentParam
        if(typeof text === 'string'){
            // LG can remove the app name but leave "в приложении" in the spoken query.
            text = text.trim()
                .replace(/^(?:найди|найти|поищи|включи|запусти|воспроизведи|play|search for)\s+/i,'')
                .replace(/\s+в\s+(?:приложении(?:\s+(?:лампа|lampa))?|лампе|lampa)[.!?]?$/i,'')
        }
    }
    if(typeof text !== 'string' || text.length > 120 || /[<>\x00-\x1f]/.test(text)) return ''
    return text.trim()
}

export default function initVoiceSearch(){
    let system = window.webOSSystem || window.PalmSystem
    if(!system) return
    let pending = searchText(system.launchParams)
    let ready = false

    function deliver(){
        if(!ready || !pending || document.hidden) return
        let input = pending
        pending = ''
        if(document.body.classList.contains('search--open')) Lampa.Search.close()
        Lampa.Search.open({input})
    }

    function receive(event){
        let input = searchText(event.detail)
        if(!input) return
        pending = input
        deliver()
    }
    document.addEventListener('webOSLaunch',receive)
    document.addEventListener('webOSRelaunch',receive)
    document.addEventListener('visibilitychange',deliver)
    Lampa.Listener.follow('app',function(event){
        if(event.type === 'ready') setTimeout(function(){
            ready = true
            deliver()
        },1000)
    })
}
