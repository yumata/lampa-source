using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
internal sealed partial class PlayerWindow {
    async Task Test(){
        string log=Path.Combine(App.Root,"test.log");
        File.WriteAllText(Path.Combine(App.Root,"error.txt"),"");
        Action<string> note=s=>File.AppendAllText(log,s+"\r\n");
        note("Start "+DateTime.Now+" "+server.State);
        Func<string,Task<string>> js=async code=>await web.ExecuteScriptAsync(code);
        Func<string,int,Task> wait=async(code,attempts)=>{
            for(int i=0;i<attempts;i++){
                if(await js("!!("+code+")")=="true")return;
                await Task.Delay(300);
            }
            note(await js("document.body.innerText.slice(-450)"));
            throw new Exception("Timeout "+code);
        };
        Func<string,Task> shot=async name=>{
            using(var stream=File.Create(Path.Combine(App.Root,name+".png")))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
        };
        await Task.Delay(2200);
        note(await js("[location.href,document.readyState,window.appready,typeof window.Lampa,document.body.innerText.slice(0,120)]"));
        await shot("startup");
        await wait("window.appready && document.querySelector('#cinema .tools')",100);
        await Task.Delay(2400);
        note(await js("[Lampa.Torserver.url(),Lampa.Storage.field('parser_torrent_type'),Lampa.Plugins.loaded(),document.body.innerText.slice(0,170)]"));
        await wait("document.querySelector('#cinema .hero .art')?.naturalWidth && document.querySelector('#cinema .tile img')?.naturalWidth",80);
        await Task.Delay(900);
        await shot("main");
        await js("document.querySelector('#cinema [data-go=profile]').click()");
        await wait("document.querySelector('#cinema .network')",20);
        await shot("profile32");
        await js("document.querySelector('.network [data-val=friends]').click();document.querySelector('dialog [data-val=invite]').click()");
        var point=json.Deserialize<int[]>(await js("(()=>{const r=document.querySelector('dialog [data-val=invite]').getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})()"));
        foreach(var action in new[]{"mousePressed","mouseReleased"})await web.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",json.Serialize(new {type=action,x=point[0],y=point[1],button="left",clickCount=1}));
        await wait("document.querySelector('dialog[open] textarea')?.value.startsWith('LAMPA31|friend|http://127.0.0.1:')",45);
        await js("document.querySelector('dialog').close()");
        await js("document.querySelector('.network [data-val=friends]').click()");
        await wait("document.querySelector('.netStatus')?.innerText.includes('Синхронизация в')",50);
        note("Independent sync "+await js("[window.lampa_settings.account_use,document.querySelector('.netStatus').innerText]"));
        await shot("linked32");
        await js("document.querySelector('dialog').close()");
        await js("document.querySelector('#cinema [data-go=home]').click()");
        await wait("document.querySelector('#cinema .hero')",40);
        OpenRoom();
        for(int n=0;n<50;n++){
            await Task.Delay(200);
            if(room?.view.CoreWebView2!=null&&await room.view.CoreWebView2.ExecuteScriptAsync("!!document.querySelector('#setup:not([hidden])')")=="true")break;
        }
        var roomWeb=room.view.CoreWebView2;
        note("Room launch "+await roomWeb.ExecuteScriptAsync("document.body.innerText.slice(0,100)"));
        bool testAuto=false;
        note("Room page "+await roomWeb.ExecuteScriptAsync("document.body.innerText.slice(0,120)"));
        if(await roomWeb.ExecuteScriptAsync("!!document.querySelector('#setup:not([hidden])')")!="true")throw new Exception("Room launcher failed");
        using(var capture=File.Create(Path.Combine(App.Root,"room.png")))await roomWeb.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,capture);
        note("Room launcher OK");
        string clip=Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","..","local-sample.mp4"));
        if(File.Exists(clip)){
            var fixture=Convert.ToBase64String(File.ReadAllBytes(clip));

            await roomWeb.ExecuteScriptAsync("(()=>{const f=document.querySelector('#file'),dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('"+fixture+"'),x=>x.charCodeAt(0))],'test.mp4',{type:'video/mp4'}));f.files=dt.files;f.dispatchEvent(new Event('change'));document.querySelector('#start').click()})()");
            for(int n=0;n<(testAuto?180:40);n++){
                await Task.Delay(200);
                if(await roomWeb.ExecuteScriptAsync("!!document.querySelector('#invite').value")=="true")break;
            }
            if(await roomWeb.ExecuteScriptAsync("document.querySelector('#invite').value.includes('/#join=')")!="true")throw new Exception("Room invite failed");
            if(testAuto && await roomWeb.ExecuteScriptAsync("document.querySelector('#invite').value.startsWith('https://')")!="true")throw new Exception("Not a public URL");
            if(testAuto)note("Capture tracks "+await roomWeb.ExecuteScriptAsync("broadcast?.getTracks().map(track=>track.kind)"));note("WebView2 file and invitation OK");
            await roomWeb.ExecuteScriptAsync("document.querySelector('#leave').click()");
            await Task.Delay(400);if(room!=null||!browser.Visible)throw new Exception("Player did not return to catalogue");
        }
        room?.Close();
        await js("document.querySelector('#cinema [data-go=desktop]').click()");
        await Task.Delay(350);
        note("Native menu opened "+menu.Visible);
        if(!menu.Visible)throw new Exception("Native menu did not open");
        await js("document.querySelector('#cinema .hero').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
        await Task.Delay(300);
        note("Outside click closed "+!menu.Visible);
        if(menu.Visible)throw new Exception("Menu still open");
        MenuOpen();await Task.Delay(250);MenuOpen();await Task.Delay(250);
        note("Menu toggle closed "+!menu.Visible);
        if(menu.Visible)throw new Exception("Menu toggle failed");
        await js("document.querySelector('#cinema [data-go=browse]').click();document.querySelector('#cinema [data-val=people]').click()");
        await wait("document.querySelector('#cinema .publicList')",90);
        await Task.Delay(1300);
        await shot("community");
        note("TMDB lists "+await js("document.querySelectorAll('#cinema .publicList').length"));
        await js("document.querySelector('#cinema [data-go=home]').click()");
        await wait("document.querySelector('#cinema .tile')",60);
        await js("document.querySelector('#cinema .tile [data-go=rate]').click();document.querySelector('#cinemaDialog [data-val=S]').click();document.querySelector('#cinema nav [data-go=later]').click();document.querySelector('#cinema [data-val=tiers]').click()");
        note("S tier "+await js("document.querySelectorAll('#cinema .tierRow[data-tier=S] .tile').length"));
        await js("document.querySelector('#cinema [data-go=home]').click()");
        await js("Lampa.Torserver.connected(function(v){window.okTS=v.EnableRutorSearch},function(){window.okTS='fail'})");
        await wait("window.okTS===true",25);
        note("server connection OK");
        await js("fetch('http://127.0.0.1:18090/search/?query=Big%20Buck%20Bunny').then(r=>r.json()).then(rows=>{window.fields=Object.keys(rows[0]||{});window.testResults=rows.length})");
        await wait("window.testResults>0",80);note("Search results "+await js("[window.testResults,window.fields]"));
        MenuOpen();
        await Task.Delay(300);
        note("Menu "+menu.Visible);
        menu.Close();
        SetManual(true);await Task.Delay(200);note("Fullscreen "+full);SetManual(false);
        File.WriteAllText(Path.Combine(App.Plugins,"probe.js"),"window.pluginLoaded=1;");
        await js("if(!window.pluginLoaded)Lampa.Plugins.add({url:location.origin+'/plugins/probe.js',status:1})");
        await wait("window.pluginLoaded===1",12);
        note("plugin OK");
        await js("Lampa.Activity.push({url:'',component:'full',id:10378,method:'movie',source:'tmdb',card:{id:10378,title:'Big Buck Bunny',original_title:'Big Buck Bunny',source:'tmdb',release_date:'2008-04-10'}})");
        await Task.Delay(4200);
        note("Card "+await js("document.querySelector('.buttons--container')?.innerText||document.querySelector('.buttons--container')?.textContent"));
        await shot("card");
        LibrarySend(json.Serialize(new{Cmd="folder",Path=Directory.CreateDirectory(Path.Combine(App.Root,"Downloads")).FullName}));
        await Task.Delay(300);
        await js("$('.cinemaDetail .movieTogether').last().trigger('hover:enter')");
        await wait("document.querySelector('#cinemaDialog .sourceRows button')",80);
        note("Source choices "+await js("document.querySelectorAll('#cinemaDialog .sourceRows button').length"));
        await js("document.querySelector('#cinemaDialog').close()");
        await js("window.confirm=()=>true;$('.local-enable-search,.view--torrent.selector').last().trigger('hover:enter')");
        await Task.Delay(3200);
        note("Torrents "+await js("[window.testResults,document.querySelectorAll('.torrent-item').length]"));
        await shot("list");
        await js("Lampa.Torrent.start({Link:'http://127.0.0.1:19084/clip.torrent',Title:'Local Sample'},{title:'Local sample',original_title:'Local sample',id:12345,release_date:'2026-01-01'})");
        await wait("document.querySelector('video')",70);
        await Task.Delay(2000);
        await shot("video");
        note(await js("[...document.querySelectorAll('video')].map(v=>[v.videoWidth,v.duration,v.currentTime,v.paused,v.error?.message])"));
        await wait("[...document.querySelectorAll('video')].some(v=>v.currentTime>3 && v.videoWidth===640)",50);
        note("Playback OK "+await js("[...document.querySelectorAll('video')].map(v=>[v.currentTime,v.duration,v.videoWidth])"));
        var folder=Directory.CreateDirectory(Path.Combine(App.Root,"Downloads")).FullName;
        LibrarySend(json.Serialize(new{Cmd="folder",Path=folder}));
        await js("(()=>{const el=document.createElement('button');el.id='testSave';el.style.cssText='position:fixed;top:10px;left:10px;width:90px;height:55px;z-index:2147483647';el.onclick=()=>{const id=crypto.randomUUID();window.takeQueueSelection=(t)=>{window.queueTicket=t===id;return 'lib:'+JSON.stringify({Cmd:'add',Group:'QA',Rows:[{Title:'Local fixture',Key:'movie_98765432',Hash:'9f115e318819be56f6bdd32e2b5a30373453f910',Kind:'movie',Index:0}]})};window.open(location.origin+'/queue/'+id,'_blank');el.remove()};document.body.appendChild(el)})()");
        foreach(var action in new[]{"mousePressed","mouseReleased"})await web.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",json.Serialize(new {type=action,x=35,y=30,button="left",clickCount=1}));
        await wait("window.queueTicket",15);
        note("Gesture to native queue OK");
        await wait("document.querySelector('nav [data-go=queue]').textContent==='Очередь'",30);
        for(int i=0;i<50&&Directory.GetFiles(folder,"*.mp4").Length==0;i++)await Task.Delay(300);
        note("Disk "+Directory.GetFiles(folder,"*.mp4").Length);
        web.Reload();await Task.Delay(2000);
        await wait("window.appready&&window.pluginLoaded===1",100);
        await wait("document.querySelector('.cinemaHome')",40);
        await Task.Delay(3500);
        note("Reloaded activity "+await js("[Lampa.Activity.active()?.component,Lampa.Controller.enabled().name,document.querySelector('#cinema').hidden]"));
        note("Return to home "+await js("(()=>{try{window.jQuery('.cinemaHome').trigger('hover:enter');return [Lampa.Activity.active()?.component,document.querySelector('#cinema').hidden]}catch(e){return String(e)}})()"));
        await wait("document.querySelector('#cinema:not([hidden]) .tile')",80);
        await js("document.querySelector('#cinema nav [data-go=later]').click();document.querySelector('#cinema [data-val=tiers]').click()");
        await wait("document.querySelector('#cinema .tierRow[data-tier=S] .tile')",20);
        note("Tiers after reload "+await js("document.querySelectorAll('#cinema .tierRow[data-tier=S] .tile').length"));
        await js("document.querySelector('nav [data-go=downloads]').click()");
        await wait("document.querySelector('.dlRows [data-val=room]')",35);
        await shot("saved");
        await js("document.querySelector('.dlRows [data-val=room]').click()");
        for(int i=0;i<65;i++){
            await Task.Delay(200);
            if(room?.view.CoreWebView2!=null&&await room.view.CoreWebView2.ExecuteScriptAsync("document.querySelector('#filename')?.textContent.includes('Local fixture')")=="true")break;
        }
        note("Saved Room "+await room.view.CoreWebView2.ExecuteScriptAsync("document.querySelector('#filename')?.textContent"));
        room.Close();
        await js("document.querySelector('.dlRows [data-val=play]').click()");
        await wait("[...document.querySelectorAll('video')].some(v=>v.currentTime>1&&v.videoWidth===640&&v.src.includes('127.0.0.1'))",50);
        note("Local player OK");
        note("Plugin reload OK "+await js("[Lampa.Torserver.url(),Lampa.Storage.field('parser_use')]"));
        Close();
    }
}
