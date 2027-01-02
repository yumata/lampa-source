import Video from './video'
import Panel from './panel'
import Segments from './segments'
import Subtitles from './subtitles'
import GstAudio from './gst_audio'
import AudioExternal from './audio_external'
import Torserver from '../torserver'
import Choices from './choice_menu'
import {matchSubtitle} from './switch_choice'
import Noty from '../noty'
import Lang from '../../core/lang'

function subtitles(video){
    return Array.from(video.customSubs || video.textTracks || [])
}

export function selectedSubtitle(){
    return subtitles(Video.video()).find(t=>t.selected || t.mode === 'showing')
}

// Keep the card, episode, timeline and playlist object. Never carry a previous
// provider's headers, retry callback or viewed closure into another source.
const streamFields = [
    'url','url_orig','url_reserve','quality','quality_switched','flow_switched',
    'voiceovers','voice_name','translate','headers','segments','ffprobe',
    'subtitles','subtitles_call','hls_manifest_timeout','hls_type','isonline',
    'torrent_hash','choiceSource','viewed','error','callback','audio','id'
]

export function replaceStream(work,data,snapshot,choice,signal,player){
    return new Promise((resolve,reject)=>{
        if(signal.aborted || work !== player.data()) return reject(new Error('Playback changed'))
        const timeline = work.timeline
        const oldRecording = timeline?.stop_recording
        if(timeline) timeline.stop_recording = true
        let video, done = false
        const timer = setTimeout(()=>finish(new Error('Video start timeout')),30000)
        function finish(error){
            if(done) return
            done = true
            clearTimeout(timer)
            signal.removeEventListener('abort',cancel)
            Video.listener.remove('loadeddata',loaded)
            Video.listener.remove('error',failed)
            if(video) video.removeEventListener('seeked',seeked)
            if(timeline){
                timeline.stop_recording = oldRecording
                timeline.continued = true
            }
            if(error) reject(error)
            else resolve()
        }
        function cancel(){finish(new Error('Cancelled'))}
        function failed(e){if(e.fatal) finish(new Error('Cannot play stream'))}
        function seeked(){
            if(signal.aborted || video !== Video.video()) return cancel()
            if(Math.abs(video.currentTime - snapshot.position)>1) return failed({fatal:true})
            if(snapshot.paused) Video.pause()
            const tracks = subtitles(video)
            const matched = matchSubtitle(snapshot.subtitle,tracks)
            for(const track of tracks){
                track.selected = track === matched
                track.mode = track.selected ? 'showing' : 'disabled'
            }
            Video.subsview(!!matched)
            if(snapshot.subtitle && !matched) Noty.show(Lang.translate('player_choice_subtitles'))
            if(data.viewed) work.viewed = data.viewed
            finish()
        }
        function loaded(){
            if(!video || Video.video() !== video || video.readyState < 2) return
            if(snapshot.position >= video.duration) return finish(Object.assign(new Error('Stream too short'),{code:'shorter'}))
            if(snapshot.paused) Video.pause()
            if(snapshot.position > 0){
                video.addEventListener('seeked',seeked)
                Video.to(snapshot.position)
            }
            else Promise.resolve().then(()=>{if(!done) seeked()})
        }
        try{
            GstAudio.stop()
            AudioExternal.stop()
            Subtitles.suspend()
            Video.destroy(true)
            Video.clearParamas()
            Panel.resetOptions()
            Segments.destroy()
            streamFields.forEach(k=>{
                if(k === 'viewed' || data[k] === undefined) delete work[k]
                else work[k] = data[k]
            })
            if(choice){
                work.choiceSource = Object.assign({},work.choiceSource,{
                    sourceKey:choice.sourceKey,voice:choice.voice,quality:choice.quality
                })
            }
            if(work.segments) Segments.set(work.segments)
            Panel.quality(work.quality,work.url)
            Panel.setTracks(work.voiceovers)
            Panel.setTranslate(work.translate)
            Panel.setAlternatives(Choices.handler(work,player),work.choiceSource?.quality?.resolution)
            signal.addEventListener('abort',cancel,{once:true})
            Video.listener.follow('error',failed)
            Video.listener.follow('loadeddata',loaded)
            Video.url(Torserver.toPlayUrl(work.url),true)
            video = Video.video()
            Subtitles.resume(work)
            GstAudio.start(work)
            AudioExternal.start(work)
            if(video?.readyState>=2) loaded()
        }catch(error){finish(error)}
    })
}
