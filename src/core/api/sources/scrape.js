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
 * Обновить Seeders и Peers у результатов парсера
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

            // трекеры видят не всех, поэтому цифру меньше, чем у парсера, не считаем доказанной:
            // берём большую из двух. Scraped: confirmed - цифра подтверждена, alive - сиды есть, но меньше
            // dht_seeds приходит, когда трекеры никого не нашли: это грубая оценка, годится только на серую точку
            if(stat.pending || !(stat.seeders > 0 || stat.dht_seeds > 0)) return

            ;(rows[hash] || []).forEach(item=>{
                let confirmed = stat.seeders > 0 && stat.seeders >= item.Seeders
                let mark      = confirmed ? 'confirmed' : item.Scraped || 'alive'

                if(item.Scraped === mark && (!confirmed || item.Seeders === stat.seeders && item.Peers === stat.leechers)) return

                if(confirmed){
                    item.Seeders = stat.seeders
                    item.Peers   = stat.leechers
                }

                item.Scraped = mark
                changed      = true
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
