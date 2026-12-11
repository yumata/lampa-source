import Utils from '../utils/utils'
import Manifest from '../core/manifest'

let events = [
    {
        start: '10-25T00:00:00',
        end:   '10-31T23:59:00',
        name:  'halloween'
    },
    {
        start: '11-24T00:00:00',
        end:   '11-30T23:59:00',
        name:  'black-friday'
    },

    // Новогодние
    {
        start: '12-20T00:00:00',
        end:   '01-07T23:59:00',
        name:  'snow'
    },
    {
        start: '01-01T00:00:00',
        end:   '01-05T23:59:00',
        name:  'new-year'
    },
    {
        start: '03-06T00:00:00',
        end:   '03-10T23:59:00',
        name:  'womens-day'
    }
]

/**
 * Время 'MM-DDTHH:mm:ss' в указанном году по местному времени.
 * Строку 'YYYY-MM-DDTHH:mm:ss' в new Date() не передаём: старые движки (ES5) считают её временем UTC,
 * а некоторые не разбирают вовсе (Invalid Date).
 */
function toTime(year, str){
    let parts = str.split(/[-T:]/).map(n => parseInt(n, 10) || 0)

    return new Date(year, parts[0] - 1, parts[1], parts[2] || 0, parts[3] || 0, parts[4] || 0).getTime()
}

function init(){
    if(!window.lampa_settings.services) return

    let nowDate = new Date()
    let now     = nowDate.getTime()
    let year    = nowDate.getFullYear()

    events.forEach((event) => {
        let start_time = toTime(year, event.start)
        let end_time   = toTime(year, event.end)

        // событие пересекает границу года (например 12-20 -> 01-10)
        if (end_time < start_time) {
            // конец в следующем году
            end_time = toTime(year + 1, event.end)

            // если сейчас "январская" часть окна, то старт должен быть в прошлом году
            if (now < start_time) {
                start_time = toTime(year - 1, event.start)
                end_time   = toTime(year, event.end)
            }
        }

        event.start_time = start_time
        event.end_time   = end_time

        // обычно удобнее включать границы
        event.enabled = (start_time <= now) && (now <= end_time)
    })

    let enabled = events.filter(e => e.enabled)

    if(enabled.length){
        Utils.putScriptOfMirrors(enabled.map(e=>Utils.protocol() + Manifest.cub_domain + '/plugin/' + e.name),()=>{})
    }
}

export default {
    init
}