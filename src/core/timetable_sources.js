const sources = new Map()

// Exposed as Lampa.TimeTable.addSource. One batch per calendar visit.
// load({from,to}, send) may return a function to cancel background work.
export function addSource(name,load){
    if(!name || typeof load !== 'function') throw new TypeError('Invalid timetable source')
    const source = {load}
    sources.set(name,source)
    return ()=>{
        if(sources.get(name) === source) sources.delete(name)
    }
}

export function hasSources(){
    return sources.size > 0
}

export function collectSources(range,emit){
    let active = true
    const cleanup = []
    Array.from(sources).forEach(([name,source])=>{
        let sent = false
        try {
            const cancel = source.load({...range},events=>{
                if(sent || !active || sources.get(name) !== source || !Array.isArray(events)) return
                sent = true
                events.forEach(emit)
            })
            if(typeof cancel === 'function') cleanup.push(cancel)
        }
        catch(error){ console.warn('Timetable source failed',name) }
    })
    return ()=>{
        active = false
        cleanup.forEach(cancel=>{
            try { cancel() }
            catch(error){ console.warn('Timetable cancellation failed') }
        })
    }
}

export function episodeKey(event){
    const {card,episode} = event || {}
    if(!card || !episode || !Number.isInteger(card.id) || card.id <= 0 ||
        !['tmdb','cub'].includes(card.source) || !(card.name || card.original_name) ||
        !Number.isInteger(episode.season_number) || !Number.isInteger(episode.episode_number) ||
        typeof episode.air_date !== 'string') return
    return [card.id,episode.season_number,episode.episode_number].join(':')
}
