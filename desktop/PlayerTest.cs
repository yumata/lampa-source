using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

internal sealed partial class PlayerWindow {
    async Task Test(){
        var log=Path.Combine(App.Root,"player.log");
        File.WriteAllText(log,"");
        File.WriteAllText(Path.Combine(App.Root,"error.txt"),"");
        Func<string,Task<string>> js=code=>web.ExecuteScriptAsync(code);
        Func<string,Task> wait=async code=>{
            for(int i=0;i<150;i++){
                if(await js("!!("+code+")")=="true")return;
                await Task.Delay(260);
            }
            throw new Exception("Timeout "+code+" "+await js("document.body.innerText.slice(-300)"));
        };
        await wait("window.appready && document.querySelector('#cinema .jobsIcon') && !document.querySelector('#dawn')");
        await js(@"window.errors=[];window.addEventListener('error',e=>errors.push(e.message));window.Audio=class extends Audio{constructor(){super();window.qaAudio=this}};
        document.querySelector('.jobsIcon').click()");
        await wait("document.querySelectorAll('.dlRows [data-val=internal]').length>=2");
        var multi=await js("!!document.querySelector('.dlRows [data-id=demo48abcdefghij][data-go=trackOptions]')")=="true";
        if(multi){
            await js("document.querySelector('[data-id=demo48abcdefghij][data-go=trackOptions]').click()");
            await wait("document.querySelector('.chooseVoice')?.options.length===4");
            await js("for(const [sel,i] of [['.chooseVoice',1],['.chooseSubtitle',0]]){const o=document.querySelector(sel);o.value=i;o.onchange()}");
            await Task.Delay(300);
            using(var bmp=File.Create(Path.Combine(App.Root,"choice.png")))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,bmp);
            await js("document.querySelector('#cinemaDialog .cancel').click()");
        }
        for(int i=0;i<2;i++){
            await js("window.qaAudio=null;document.querySelectorAll('.dlRows [data-val=internal]')["+i+"].click()");
            await wait("document.querySelector('#iskraControls')");
            if(i==0&&multi){
                await wait("Lampa.PlayerVideo.video().readyState>0");
                await Task.Delay(1150);
                await js("Lampa.PlayerVideo.video().currentTime=2");
                await wait("document.querySelector('.iskraCaption')?.textContent.includes('Первая реплика')&&window.qaAudio?.src.includes('track=1')");
            }
            await Task.Delay(3100);
            if(i==0&&multi)File.AppendAllText(log,await js("({sub:document.querySelector('.iskraCaption').innerText,voice:window.qaAudio?.src.includes('track=1'),skip:document.querySelector('.skipSection').innerText})")+"\n");
            var state=@"(()=>{const v=Lampa.PlayerVideo.video(),a=window.qaAudio;return {width:v.videoWidth,volume:v.volume,muted:v.muted,error:v.error?.message,time:v.currentTime,audio:a?.currentTime,ready:a?.readyState,bytes:v.webkitAudioDecodedByteCount,external:a?.webkitAudioDecodedByteCount,tracks:v.audioTracks?.length,errors,ad:!!document.querySelector('.ad-preroll'),status:document.body.innerText.slice(-155)}})()";
            File.AppendAllText(log,await js(state)+"\n");
            await js("document.querySelector('[data-act=forward]').click()");
            await Task.Delay(1350);
            File.AppendAllText(log,await js(state)+"\n");
            await js("document.querySelector('[data-act=play]').click()");
            if(i==0&&multi)await js("document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyA',key:'a',bubbles:true,cancelable:true}))");
            else await js("document.querySelector('[data-act=audio]').click()");
            await Task.Delay(450);
            if(i==0&&multi){
                File.AppendAllText(log,await js("({columns:document.querySelectorAll('.langColumns section').length,controller:Lampa.Controller.enabled()?.name,modal:!!document.querySelector('dialog[open],.selectbox__body.show,.modal'),errors})")+"\n");
                await wait("document.querySelectorAll('.langColumns section:first-child button').length===4&&document.querySelector('.iskraCaption')?.textContent.includes('после перемотки')");
                await js("document.querySelectorAll('.langColumns section:first-child button')[3].click()");
                await wait("window.qaAudio?.src.includes('track=2')&&window.qaAudio.readyState>1");
                await js("document.querySelector('[data-act=play]').click()");
                await Task.Delay(1450);
                await wait("window.qaAudio?.webkitAudioDecodedByteCount>0&&Math.abs(window.qaAudio.currentTime-Lampa.PlayerVideo.video().currentTime)<0.35");
                File.AppendAllText(log,await js(state)+"\n");
                await js("if(!document.querySelector('.langColumns')?.offsetWidth)document.querySelector('[data-act=audio]').click()");
                await Task.Delay(250);
            }
            using(var bmp=File.Create(Path.Combine(App.Root,"transport"+i+".png")))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,bmp);
            await js("document.querySelector('[data-act=back]').click()");
            await wait("!document.querySelector('#iskraControls') && !document.querySelector('#cinema').hidden");
        }
        File.AppendAllText(log,"done\n");
        Close();
    }
}
