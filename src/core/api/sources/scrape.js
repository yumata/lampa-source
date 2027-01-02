import Reguest from '../../../utils/reguest'
import Utils from '../../../utils/utils'

// TorrScrape: живые сиды и пиры по magnet-ссылкам поверх выдачи парсера
const SERVER     = 'jac.red'
const BATCH      = 2000 // лимит сервиса на один POST
const POLL_DELAY = 1000
const POLL_LIMIT = 30

// Сервис отклоняет весь POST из-за одной неверной строки, поэтому отправляем только явные BTIH
const MAGNET = /^magnet:\?(?:[^#]*&)?xt=urn:btih:(?:[a-f0-9]{40}|[a-z2-7]{32})(?=&|#|$)/i

/**
 * Дополнить результаты парсера цифрами с трекеров: LiveSeeds и LivePeers, либо LiveDht
 * @param {Array} items результаты парсера, изменяются на месте
 * @param {Function} onupdate вызывается, когда хотя бы одна цифра изменилась
 * @returns {Function} отменить проверку
 */
function check(items, onupdate){
    // только выдача jac.red: magnet-ссылки других парсеров никуда не отправляем
    let found = items.filter(item=>item.jacred && MAGNET.test(item.MagnetUri || ''))
    let stops = []

    for(let i = 0; i < found.length; i += BATCH) stops.push(batch(found.slice(i, i + BATCH), onupdate))

    return ()=>stops.forEach(stop=>stop())
}

function batch(items, onupdate){
    let network = new Reguest()
    let url     = Utils.checkEmptyUrl(SERVER) + '/api/search/scrape'
    let rows    = {}
    let polls   = 0
    let timer

    function apply(reply){
        let changed = false

        Object.keys(reply.results || {}).forEach(hash=>{
            let stat = reply.results[hash]

            // Цифры парсера не трогаем: трекеры видят не всех, поэтому показываем обе.
            // dht_seeds приходит, когда трекеры никого не нашли: оценка грубая, цифрой её не показываем
            if(stat.pending) return

            ;(rows[hash] || []).forEach(item=>{
                if(stat.seeders > 0){
                    if(item.LiveSeeds === stat.seeders && item.LivePeers === stat.leechers) return

                    item.LiveSeeds = stat.seeders
                    item.LivePeers = stat.leechers
                }
                else if(stat.dht_seeds > 0 && !item.LiveDht) item.LiveDht = true
                else return

                changed = true
            })
        })

        if(changed) onupdate()
    }

    function next(reply, id){
        apply(reply)

        if(reply.status !== 'running' || !id || polls++ >= POLL_LIMIT) return

        timer = setTimeout(()=>{
            network.timeout(5000)
            network.native(url + '/' + id + '?since=' + reply.version, json=>next(json, id), ()=>{})
        }, POLL_DELAY)
    }

    network.timeout(10000)

    network.native(url, reply=>{
        // order повторяет порядок отправленных magnet-ссылок
        ;(reply.order || []).forEach((hash, i)=>{
            if(!rows.hasOwnProperty(hash)) rows[hash] = []

            rows[hash].push(items[i])
        })

        next(reply, reply.operation_id)
    }, ()=>{}, JSON.stringify({magnets: items.map(item=>item.MagnetUri)}), {
        headers: {'Content-Type': 'application/json'}
    })

    return ()=>{
        clearTimeout(timer)

        network.clear()
    }
}

export default {
    check
}
