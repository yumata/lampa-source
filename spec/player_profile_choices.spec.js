import {expect, test, vi, afterEach} from 'vitest'
import {listProfiles, taskId, supportsProfiles} from '../src/interaction/player/profile_choices'
import {prepareNext} from '../src/interaction/player/choice_session'
import {torrentHeaders} from '../src/interaction/player/torrent_headers'
vi.mock('../src/utils/utils',()=>({default:{checkEmptyUrl:url=>url}}))

vi.mock('../src/core/storage/storage',()=>({default:{
    field:()=>false, get:()=>'', value:()=>''
}}))

const base='https://media.example.org/reverse/ts'
vi.mock('../src/interaction/torserver',()=>({default:{url:()=> 'https://media.example.org/reverse/ts'}}))
const hash='a'.repeat(40)
const ctx={menu:'quality',catalog:'tmdb',mediaId:'10',mediaType:'movie',hash,fileId:4,
    url:base+'/stream/demo.mkv?index=4&link='+hash,voice:'Studio A',sourceKey:hash,quality:{range:'SDR',mode:'fixed',resolution:'1080p'}}
const signal=new AbortController().signal
const profile={id:'avc-720-v1',width:1280,height:720,codec:'avc',video_kbps:2500}
function fixture(enabled=true,busy=false){
    const calls=[]
    vi.stubGlobal('fetch',async(url,opts)=>{
        const u=new URL(url)
        calls.push(u)
        expect(u.href.startsWith(base+'/gst/')).toBe(true)
        expect(opts.redirect).toBe('error')
        const response=data=>({ok:true,json:async()=>data,text:async()=>data})
        if(u.pathname.endsWith('/settings'))return response({built_in:true,profiles_enabled:enabled})
        if(u.pathname.endsWith('/profiles'))return response({profiles:[profile],audio:[0,1]})
        if(u.pathname.endsWith('/probe'))return response({DurationNS:1200e9,Tracks:[
            {Type:'video',Width:1920,Height:1080},{Type:'audio',Index:0,Title:'Original'},{Type:'audio',Index:1,Title:'Studio A'}]})
        if(u.pathname.endsWith('/master.m3u8'))return busy ? {ok:false,status:503} :
            response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2500000\n../'+hash+'..session/video.m3u8?audio=1')
        if(u.pathname.endsWith('/remove'))return response({success:true})
        throw Error('Unexpected request')
    })
    return calls
}
afterEach(()=>vi.unstubAllGlobals())
test('ownedRelease: lazy, prefix preserved, matches title instead of reusing index and releases only its own session once',async()=>{
    const calls=fixture()
    const rows=await listProfiles({...ctx,audio:0},signal)
    const target=await rows.find(x=>x.kind==='profile').resolve(signal)
    expect(calls.filter(u=>u.pathname.endsWith('master.m3u8'))).toHaveLength(0)
    const data=await target.open(signal)
    const url=new URL(data.url)
    expect(url.searchParams.get('audio')).toBe('1')
    expect(url.searchParams.get('index')).toBe('4')
    expect(url.searchParams.get('profile')).toBe(profile.id)
    expect(url.searchParams.get('sid')).toBeTruthy()
    expect(url.href).toBe(calls.at(-1).href)
    expect(data.torrent_hash).toBeUndefined()
    await target.release()
    await target.release()
    expect(calls.filter(u=>u.pathname.endsWith('/remove')).map(u=>u.searchParams.get('id'))).toEqual([hash+'..session'])
})
test('inactive or unsupported paths keep original without probing',async()=>{
    const calls=fixture(false)
    expect(await listProfiles(ctx,signal)).toEqual([])
    expect(calls).toHaveLength(1)
    expect(supportsProfiles({...ctx,url:'https://bad.invalid/?x='+ctx.url})).toBe(false)
    expect(supportsProfiles({...ctx,quality:{range:'HDR'}})).toBe(false)
    expect(supportsProfiles({...ctx,fileId:0})).toBe(false)
})
test('busy master never removes another viewer',async()=>{
    const calls=fixture(true,true)
    const rows=await listProfiles(ctx,signal)
    const target=await rows[0].resolve(signal)
    await expect(target.open(signal)).rejects.toMatchObject({status:503})
    await target.release()
    expect(calls.some(u=>u.pathname.endsWith('/remove'))).toBe(false)
})
test('reject a different server, torrent or parent path in child URI',()=>{
    const master=base+'/gst/'+hash+'/master.m3u8'
    for(const child of ['https://else.invalid/gst/'+hash+'..id/video.m3u8','/gst/'+hash+'..id/video.m3u8','../'+('b'.repeat(40))+'..id/video.m3u8']){
        expect(()=>taskId(master,'#EXTM3U\n'+child,hash)).toThrow()
    }
})
test('unknown voice with ambiguous tracks never defaults to track zero',async()=>{
    fixture()
    expect(await listProfiles({...ctx,voice:'Absent'},signal)).toEqual([])
})

test('stock GST URL confirms audio zero for this file and preserves its viewed callback',async()=>{
    fixture()
    const url=base+'/gst/'+hash+'/master.m3u8?index=4&audio=0'
    const viewed=()=>{}
    const rows=await listProfiles({...ctx,url,voice:'',fileId:undefined,original:{url,viewed}},signal)
    expect(rows.map(({voice,audio})=>[voice,audio])).toEqual([['Original',0]])
    const target=await rows[0].resolve(signal)
    expect((await target.open(signal)).viewed).toBe(viewed)
})

test('next episode offers confirmed titles from the new file without copying the playlist audio index',async()=>{
    fixture()
    const url=base+'/gst/'+hash+'/master.m3u8?index=4&audio=0'
    const episode={...ctx,mediaType:'tv',season:1,episode:2,menu:'next',url,voice:'Original',audio:0,original:{url}}
    const rows=await listProfiles(episode,signal)
    expect(rows.map(({voice,audio})=>[voice,audio])).toEqual([['Original',0],['Studio A',1]])
    const preferred={sourceKey:hash,voice:'Studio A',quality:{mode:'fixed',resolution:'720p',range:'SDR',profileId:profile.id}}
    const result=await prepareNext(preferred,episode,{},rows,signal)
    expect(result.status).toBe('exact')
    expect(result.target.choice.audio).toBe(1)
})

test('track language never becomes a confirmed voice',async()=>{
    vi.stubGlobal('fetch',async url=>{
        const value=url.endsWith('/settings') ? {built_in:true,profiles_enabled:true} :
            url.includes('/profiles?') ? {profiles:[profile],audio:[0]} :
                {Tracks:[{Type:'audio',Index:0,Language:'rus'}],DurationNS:90e9}
        return {ok:true,json:async()=>value}
    })
    const rows=await listProfiles({...ctx,voice:''},signal)
    expect(rows.map(({voice,audio})=>[voice,audio])).toEqual([['',0]])
})

test('return to the original remains available when the server disables profiles',async()=>{
    fixture(false)
    const original={url:ctx.url,voice_name:'Studio A'}
    const rows=await listProfiles({...ctx,original,quality:{...ctx.quality,profileId:profile.id}},signal)
    expect(rows.map(r=>r.kind)).toEqual(['local'])
    expect((await rows[0].resolve(signal)).playData.url).toBe(ctx.url)
})

test('origin fallback survives the settings endpoint going offline',async()=>{
    vi.stubGlobal('fetch',async()=>{throw Error('offline')})
    const original={url:ctx.url}
    const rows=await listProfiles({...ctx,original,quality:{...ctx.quality,profileId:profile.id}},signal)
    expect(rows.map(r=>r.kind)).toEqual(['local'])
})
test('authorization remains on the configured secure media path',()=>{
    const auth={field:()=>true,get:key=>key==='torrserver_url' ? base : 'example',value:()=> 'fixture'}
    expect(torrentHeaders(base+'/gst/settings',base,auth)).toHaveProperty('Authorization')
    for(const url of ['https://else.invalid/reverse/ts/gst/seg','https://media.example.org/reverse/ts-other/seg',
        'http://media.example.org/reverse/ts/seg','https://media.example.org/reverse/ts/../outside']){
        expect(torrentHeaders(url,base,auth)).toEqual({})
    }
})

test('direct streams with unknown audio allow explicit track selection, never a guessed default',async()=>{
    fixture()
    const options=await listProfiles({...ctx,voice:'',audio:null},signal)
    expect(options.map(r=>[r.audio,r.voice])).toEqual([[0,'Original'],[1,'Studio A']])
})
