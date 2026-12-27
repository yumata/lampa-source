// Built only with -TestDevices. Separate profile. Local by default, --published tests the public PWA.
using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

internal sealed partial class PlayerWindow {
    string TestPath(string name)=>Path.Combine(App.Root,name);
    async Task<string> Eval(string code)=>await web.ExecuteScriptAsync(code);
    async Task Until(string code){
        for(int n=0;n<180;n++){
            if(await Eval("!!("+code+")")=="true")return;
            await Task.Delay(200);
        }
        throw new Exception("Timeout "+code+" "+await Eval("document.querySelector('dialog')?.innerText"));
    }
    async Task SavePreview(string name){
        using(var stream=File.Create(TestPath(name+".png")))
            await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
    }
    async Task Press(string selector){
        var el="document.querySelector("+json.Serialize(selector)+")";
        await Until(el);
        await Task.Delay(360);
        var point=json.Deserialize<int[]>(await Eval("(()=>{const r="+el+".getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})()"));
        foreach(var action in new[]{"mousePressed","mouseReleased"})
            await web.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",json.Serialize(new {type=action,x=point[0],y=point[1],button="left",clickCount=1}));
    }
    async Task AwaitBrowser(string name){
        for(int n=0;n<240;n++){
            if(File.Exists(TestPath(name)))return;
            if(File.Exists(TestPath("abort")))throw new Exception("Browser test stopped");
            await Task.Delay(200);
        }
        throw new Exception("Browser timeout "+name);
    }
    async Task TestSharedQueue(){
        await Eval("document.querySelector('nav [data-go=media]').click()");
        await Press("[data-go=subpage][data-val=downloads]");
        await Until("document.querySelector('.dlRows .jobTitle')");
        await Press(".dlRows .jobTitle");
        await Until("document.querySelector('.filmHero [data-go=addTo]')");
        await Press(".filmHero [data-go=addTo]");
        await Press("[data-go=addTrack][data-i='-1']");
        await Until("JSON.parse(localStorage['cinema-v2-local']).later.movie_90001");
        await Eval("document.querySelector('nav [data-go=playlists]').click()");
        await Until("document.querySelector('[data-go=listRoom]')");
        await Eval("Lampa.Api.sources.tmdb.get=(path,opts,ok)=>ok({results:[{media_type:'movie',id:90003,title:'Local fixture Three',release_date:'2025-01-01'}]});window.iskraServer=true");
        await Press("[data-go=listRoom]");
        for(int i=0;i<100&&room?.view.CoreWebView2==null;i++)await Task.Delay(200);
        var stage=room.view.CoreWebView2;
        Func<string,Task> waitFor=async expression=>{
            for(int i=0;i<150;i++){
                if(await stage.ExecuteScriptAsync("!!("+expression+")")=="true")return;
                await Task.Delay(200);
            }
            throw new Exception(expression+" "+await stage.ExecuteScriptAsync("document.body.innerText.slice(0,700)"));
        };
        await waitFor("document.querySelector('#setup:not([hidden])')");
        await stage.ExecuteScriptAsync("document.querySelector('#start').click()");
        await waitFor("document.querySelector('#listName').textContent==='На потом' && document.querySelector('#lineup .current')");
        await stage.ExecuteScriptAsync("document.querySelector('#findFilm').value='Local fixture';document.querySelector('#suggest button').click()");
        await waitFor("document.querySelector('#results button')");
        await stage.ExecuteScriptAsync("document.querySelector('#results button').click()");
        await waitFor("document.querySelector('.getItem')");
        await stage.ExecuteScriptAsync("document.querySelector('.getItem').scrollIntoView({block:'center'})");
        await Task.Delay(450);
        var point=json.Deserialize<int[]>(await stage.ExecuteScriptAsync("(()=>{const r=document.querySelector('.getItem').getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})()"));
        foreach(var action in new[]{"mousePressed","mouseReleased"})
            await stage.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",json.Serialize(new {type=action,x=point[0],y=point[1],button="left",clickCount=1}));
        await waitFor("document.querySelector('#lineup li:last-child .playItem')");
        await stage.ExecuteScriptAsync("document.querySelector('#lineup li:last-child .playItem').click()");
        await waitFor("document.querySelector('#lineup li:last-child.current')");
        File.WriteAllText(TestPath("complete"),"ok");
        room.Close();Close();
    }
    async Task Test(){
        await Until("window.appready && document.querySelector('#cinema .tools') && !document.querySelector('#dawn')");
        if(Array.IndexOf(Environment.GetCommandLineArgs(),"--room")>=0){await TestSharedQueue();return;}
        await Eval("document.querySelector('nav [data-go=playlists]').click()");
        await Until("document.querySelector('[data-go=newList]')");
        await Eval("document.querySelector('[data-go=newList]').click();document.querySelector('dialog input').value='С компьютера';document.querySelector('[data-go=makeList]').click()");
        await Eval("document.querySelector('nav [data-go=home]').click()");
        await Press("#cinema .tools [data-go=devices]");
        await Until("document.querySelector('[data-pair=start]')");
        await SavePreview("choose");
        bool direct=Array.IndexOf(Environment.GetCommandLineArgs(),"--published")>=0;
        if(await Eval("document.querySelector('.devicePanel .primary')?.dataset.pair==='start'")!="true")throw new Exception("Wi-Fi is not the default");
        await Press(direct?"[data-pair=mobile]":"[data-pair=start]");
        await Until("document.querySelector('.pairRow img')");
        if(direct)File.WriteAllText(TestPath("invitation"),json.Deserialize<string>(await Eval("document.querySelector('.pairRow img').dataset.invitation")));
        await SavePreview("qr");
        await Until("document.querySelector('.pairProgress[data-step=\"0\"]')");
        File.WriteAllText(TestPath("ready"),"ok");
        if(!direct){
            await Until("document.querySelector('.pairProgress[data-step=\"1\"]')");
            File.WriteAllText(TestPath("page"),"ok");
        }
        await Until("document.querySelector('.pairPin')");
        await SavePreview("code");
        var pin=json.Deserialize<string>(await Eval("document.querySelector('.pairPin').textContent"));
        await AwaitBrowser("code");
        if(pin!=File.ReadAllText(TestPath("code")))throw new Exception("PIN mismatch");
        await Press(".devicePanel .primary");
        await Until("document.querySelector('.pairPeer')");
        await SavePreview("approved");
        await Until("JSON.parse(localStorage['cinema-v2-local']).playlists.some(x=>x.name==='С iPhone')");
        File.WriteAllText(TestPath("received"),"ok");
        if(direct){
            if(devicesProcess!=null)throw new Exception("Unexpected LAN listener");
            File.WriteAllText(TestPath("complete"),"ok");
            Close();return;
        }
        await AwaitBrowser("reconnected");
        await Eval("window.beforePcRefresh=true");
        web.Reload();
        await Until("!window.beforePcRefresh && window.appready && document.querySelector('#cinema .tools') && !document.querySelector('#dawn')");
        if(devicesProcess!=null)throw new Exception("Listener outlived its profile");
        File.WriteAllText(TestPath("closed"),"ok");
        await AwaitBrowser("restart");
        await Press("#cinema .tools [data-go=devices]");
        await Until("document.querySelector('[data-pair=start]')");
        await Press("[data-pair=start]");
        await Until("document.querySelector('.pairRow img') && document.querySelector('.pairPeer')");
        File.WriteAllText(TestPath("resumed"),"ok");
        await AwaitBrowser("paired");
        if(await Eval("!!document.querySelector('.pairPin')")!="false")throw new Exception("Unnecessary re-pairing");
        await Press(".pairPeer button");
        File.WriteAllText(TestPath("revoked"),"ok");
        await AwaitBrowser("denied");
        await Until("document.querySelector('.pairPin')");
        await AwaitBrowser("renew");
        if(json.Deserialize<string>(await Eval("document.querySelector('.pairPin').textContent"))!=File.ReadAllText(TestPath("renew")))throw new Exception("Renewal PIN mismatch");
        await Press(".devicePanel .primary");
        await Until("document.querySelector('.pairPeer')");
        await AwaitBrowser("restored");
        await Press(".devicePanel>button.secondary:last-child");
        await Until("document.querySelector('[data-pair=start]')");
        if(devicesProcess!=null)throw new Exception("Device server still running");
        File.WriteAllText(TestPath("complete"),"ok");
        Close();
    }
}
