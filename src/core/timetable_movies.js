const cache = new Map()
const ttl = 24 * 60 * 60 * 1000

// Compare calendar dates as published, without applying the viewer's timezone.
export function premieres(countries){
    const first = {}
    for(const country of countries){
        if(!country || !/^[A-Z]{2}$/.test(country.iso_3166_1) || !Array.isArray(country.release_dates)) continue
        for(const release of country.release_dates){
            if(!release || ![2,3,4].includes(release.type)) continue
            const date = String(release.release_date).split('T')[0]
            if(!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
                new Date(date).toISOString().slice(0,10) !== date) continue
            const type = release.type === 4 ? 'digital' : 'cinema'
            if(!first[type] || date < first[type].date) first[type] = {date, codes:new Set()}
            if(first[type].date === date) first[type].codes.add(country.iso_3166_1)
        }
    }
    const days = {}
    Object.keys(first).forEach(type=>{
        const {date,codes} = first[type]
        if(!days[date]) days[date] = {date}
        days[date][type] = Array.from(codes).sort()
    })
    return Object.keys(days).sort().map(date=>days[date])
}

export function movieCards(cards){
    const unique = new Map()
    cards.forEach(card=>{
        if(card && card.original_title && !card.original_name && card.media_type !== 'tv' &&
            ['tmdb','cub'].includes(card.source) && Number.isInteger(card.id) && card.id > 0) unique.set(card.id,card)
    })
    return Array.from(unique.values())
}

export function loadMovies(cards, fetch, emit){
    const queue = []
    let stopped = false
    const now = Date.now()
    cache.forEach((entry,id)=>{ if(entry.until <= now) cache.delete(id) })
    movieCards(cards).forEach(card=>{
        const hit = cache.get(card.id)
        if(hit) emit(card,hit.days)
        else queue.push(card)
    })

    function next(){
        if(stopped || !queue.length) return
        const card = queue.shift()
        fetch(card.id, results=>{
            if(stopped) return
            if(Array.isArray(results)){
                const days = premieres(results)
                cache.set(card.id,{until:Date.now()+ttl,days})
                emit(card,days)
            }
            next()
        })
    }
    for(let i=0;i<3;i++) next()
    return ()=>{ stopped = true }
}
