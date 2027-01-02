import {afterEach, expect, test, vi} from 'vitest'
import Choices from '../src/interaction/player/choice_menu'

const ui = vi.hoisted(()=>({}))
vi.mock('../src/interaction/select',()=>({default:{
    show:options=>{ui.menu=options},
    refresh:(options,items)=>{options.items=items}
}}))
vi.mock('../src/core/controller',()=>({default:{enabled:()=>({name:'player'}),toggle:()=>{}}}))
vi.mock('../src/core/lang',()=>({default:{translate:key=>key}}))
vi.mock('../src/core/account/permit',()=>({default:{account:{id:1},profile:{id:1}}}))
vi.mock('../src/interaction/noty',()=>({default:{show:value=>{ui.notice=value}}}))
vi.mock('../src/utils/utils',()=>({default:{}}))

afterEach(()=>{Choices.stop(true);vi.unstubAllGlobals()})
const flush = ()=>new Promise(resolve=>setTimeout(resolve,0))

test('a failed direct switch and failed restoration allow a retry from the saved time',async()=>{
    vi.stubGlobal('$',()=>({text:value=>({html:()=>value})}))
    const data={card:{id:42,title:'Film'},voice_name:'English',url:'initial'}
    let attempts=0
    const remove=Choices.addChoiceProvider('stream',ctx=>{
        const choice={...ctx,sourceKey:'movie',kind:'online',id:'stream',verified:true}
        choice.resolve=async()=>({choice,playData:{url:'other'}})
        return [choice]
    })
    const player={data:()=>data,video:()=>null,
        capture:()=>({data:{...data},position:attempts?0:1122}),
        load:async(value,snapshot)=>{
            if(++attempts<=2) throw Error('unavailable')
            data.url=value.url
            data.position=snapshot.position
        }}
    try{
        Choices.handler(data,player)('quality',{items:[]})
        await flush()
        const row=ui.menu.items.find(item=>item.onSelect)
        await row.onSelect()
        expect(ui.menu.title).toBe('player_choice_restore_error')
        await ui.menu.items.find(item=>item.title==='player_choice_retry').onSelect()
        expect([data.url,data.position]).toEqual(['other',1122])
        expect(row.subtitle).toContain('player_choice_cut')
    }finally{remove()}
})

async function playback(){
    vi.stubGlobal('$',()=>({text:value=>({html:()=>value})}))
    const card={name:'Series',id:1}
    const episode={url:'direct-1',card,season:1,episode:1}
    const quality={mode:'fixed',resolution:'720p',range:'SDR',profileId:'720'}
    const source={sourceKey:'torrent',voice:'Studio',kind:'profile',verified:true,
        mediaType:'tv',catalog:'tmdb',mediaId:'1',season:1,id:'720',quality}
    const calls=[]
    let opens=0
    const original={...episode,choiceSource:{sourceKey:'torrent',voice:'Studio'}}
    const data={...episode,choiceSource:{sourceKey:'torrent',voice:'Studio'}}
    let failRestore=false
    const provider = ctx=>{
        const choice={...source,episode:ctx.episode}
        choice.resolve=async()=>({
            choice,
            async open(){
                const isNext=ctx.episode===2
                if(isNext){
                    calls.push('open next')
                    throw new Error('Cannot start next profile')
                }
                opens++
                calls.push('open previous')
                if(failRestore && opens>1) throw new Error('Cannot reopen previous profile')
                return {url:'profile-1',choiceSource:{...source,original}}
            },
            release(){calls.push('release '+ctx.episode)}
        })
        return [choice]
    }
    const remove=Choices.addChoiceProvider('test',provider)
    const player={data:()=>data, video:()=>null,
        capture:()=>({data:{...data},position:18,paused:true}),
        load:async(value,snapshot)=>{
            Object.assign(data,value)
            calls.push([value.url,snapshot.position,snapshot.paused])
        }}
    const menu=Choices.handler(data,player)
    menu('quality',{items:[]})
    await flush()
    await ui.menu.items.find(item=>item.onSelect).onSelect()
    expect(data.url).toBe('profile-1')
    return {
        calls, remove, data,
        failPrevious:()=>{failRestore=true},
        manual:async()=>{
            menu('quality',{items:[]})
            await flush()
            await ui.menu.items.find(item=>item.onSelect).onSelect()
        },
        next:()=>Choices.advance({...episode,episode:2,url:'direct-2'},player,()=>calls.push('launch next'))
    }
}

test('a refused next profile reopens the released episode at its saved position',async()=>{
    const session=await playback()
    try{
        expect(session.next()).toBe(true)
        await flush()
        expect(Choices.busy()).toBe(false)
        expect(session.calls.slice(2)).toEqual(['release 1','open next','release 2','open previous',['profile-1',18,true]])
    }finally{session.remove()}
})

test('manual switch and rollback failures offer the same original and retry actions',async()=>{
    const session=await playback()
    try{
        session.failPrevious()
        await session.manual()
        expect(ui.menu.items.some(row=>row.title==='player_choice_retry')).toBe(true)
        await ui.menu.items.find(row=>row.title==='player_choice_original').onSelect()
        expect(session.calls.at(-1)).toEqual(['direct-1',18,true])
        expect(Choices.busy()).toBe(false)
    }finally{session.remove()}
})

test('two refusals offer the previous original at its saved position and a retry',async()=>{
    const session=await playback()
    try{
        session.failPrevious()
        session.next()
        await flush()
        expect(ui.menu.items.some(row=>row.title==='player_choice_retry')).toBe(true)
        expect(session.calls).not.toContain('launch next')
        await ui.menu.items.find(row=>row.title==='player_choice_original').onSelect()
        expect(session.calls.at(-1)).toEqual(['direct-1',18,true])
        expect(Choices.busy()).toBe(false)
    }finally{session.remove()}
})

test('reports when a supported file has no transcoding profiles without hiding other sources',async()=>{
    vi.stubGlobal('$',()=>({text:value=>({html:()=>value})}))
    const data={card:{id:42,title:'Film'},url:'initial'}
    const remove=Choices.addChoiceProvider('profiles',async()=>[])
    const source=Choices.addChoiceProvider('online',ctx=>[{...ctx,sourceKey:'A',sourceName:'Studio',quality:{mode:'',resolution:''},kind:'online',id:'one',resolve:()=>{}}])
    try{
        Choices.handler(data,{data:()=>data,video:()=>null})('quality',{items:[{title:'360p'}]})
        await flush()
        const titles=ui.menu.items.map(item=>item.title)
        expect(titles).toContain('360p')
        expect(titles).toContain('Studio')
        expect(titles).toContain('player_choice_no_profiles')
    }finally{remove();source()}
})
