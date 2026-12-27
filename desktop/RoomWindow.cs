using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Drawing;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class PlayerWindow {
    RoomWindow room;
    void PickRoomFiles(){
        if(closing||room!=null)return;
        using(var dialog=new OpenFileDialog{
            Title="Выберите фильм или несколько видео для совместного просмотра",
            CheckFileExists=true,Multiselect=true,RestoreDirectory=true,
            Filter="Видео для совместного просмотра|*.mp4;*.m4v;*.mkv;*.webm;*.mov"}){
            if(dialog.ShowDialog(this)!=DialogResult.OK)return;
            if(dialog.FileNames.Length>1500){LibraryError("Выберите не более 1500 файлов");return;}
            foreach(var path in dialog.FileNames){
                if(!System.Text.RegularExpressions.Regex.IsMatch(path,@"(?i)\.(mp4|m4v|mkv|webm|mov)\z")){
                    LibraryError("Выберите MP4, M4V, MKV, WebM или MOV");return;
                }
            }
            OpenRoom(json.Serialize(dialog.FileNames));
        }
    }
    async void OpenSavedRoom(string playlist){
        int[] audio=null;
        try{
            var paths=json.Deserialize<string[]>(playlist);
            var ids=Array.ConvertAll(paths,p=>{
                var match=System.Text.RegularExpressions.Regex.Match(Path.GetFileNameWithoutExtension(p),@"\[([a-zA-Z0-9_-]{16})\]$");
                return match.Success?match.Groups[1].Value:"";
            });
            var result=await web.ExecuteScriptAsync("window.iskraRoomVoices?.("+json.Serialize(ids)+")");
            var choices=json.Deserialize<int[]>(result);
            if(choices!=null&&choices.Length==ids.Length)
                audio=Array.ConvertAll(choices,x=>x>=0&&x<=127?x:-1);
        }catch(Exception){ /* The host player can still select audio manually. */ }
        if(!closing&&!IsDisposed)OpenRoom(playlist,audio);
    }
    void OpenRoom(string playlist=null,int[] audio=null){
        if(closing)return;
        if(room==null||room.IsDisposed){
            room=new RoomWindow(playlist,audio);
            var screen=room;
            screen.Disposed+=(s,e)=>{
                if(!closing){Fullscreen(manual);browser.Visible=true;browser.Focus();}
                if(room==screen)room=null;
            };
            screen.Query+=payload=>{
                if(!closing&&room==screen)web.PostWebMessageAsJson(json.Serialize(new{roomQuery=payload}));
            };
            screen.AttachFile+=id=>{
                if(!closing&&room==screen)LibrarySend(json.Serialize(new{Cmd="roomAppend",ID=id}));
            };
            screen.Download+=async key=>{
                try{
                    var selection=await web.ExecuteScriptAsync("window.iskraRoomSelection?.("+json.Serialize(key)+")");
                    if(closing||room!=screen||screen.IsDisposed)return;
                    if(selection=="null"||selection=="undefined")throw new InvalidOperationException();
                    var cmd=json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(selection);
                    if((string)cmd["Cmd"]!="add"&&(string)cmd["Cmd"]!="resume")return;
                    LibraryMessage(json.Serialize("lib:"+selection),true);
                }catch(Exception){screen.Reply("{\"action\":\"failed\"}");}
            };
            screen.Mode+=value=>Fullscreen(value||manual);
            screen.view.KeyDown+=(s,k)=>{
                if(k.KeyCode==Keys.F11){k.Handled=true;BeginInvoke((Action)(()=>SetManual(!full)));}
                else if(k.KeyCode==Keys.Escape&&manual){k.Handled=true;BeginInvoke((Action)(()=>SetManual(false)));}
            };
            MenuClose();
            Controls.Add(screen);screen.BringToFront();browser.Visible=false;
            screen.Start();
        }
    }
}

// Only the loopback host can request titles and attach local files. Downloads need a native user gesture.
internal sealed class RoomWindow:UserControl{
    internal readonly WebView2 view=new WebView2{Dock=DockStyle.Fill,AllowExternalDrop=false};
    internal event Action<bool> Mode;
    internal event Action<string> Query,Download,AttachFile;
    internal void Reply(string packet){
        if(!IsDisposed&&origin!=null&&packet.Length<1048576&&view.CoreWebView2?.Source.StartsWith(origin+"/",StringComparison.Ordinal)==true)
            view.CoreWebView2.PostWebMessageAsJson(packet);
    }
    internal void Append(string packet){
        if(IsDisposed||helper==null||packet.Length>65536)return;
        var bytes=Encoding.UTF8.GetBytes(packet+"\n");
        helper.StandardInput.BaseStream.Write(bytes,0,bytes.Length);
        helper.StandardInput.BaseStream.Flush();
    }
    Process helper;
    string origin;
    readonly string playlist;
    readonly int[] voices;
    public RoomWindow(string playlist=null,int[] audio=null){
        voices=audio;
        this.playlist=playlist;
        Dock=DockStyle.Fill;
        BackColor=view.DefaultBackgroundColor=Color.FromArgb(16,16,17);
        Controls.Add(view);
    }
    internal async void Start(){
        try{
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(App.Root,"RoomProfile"));
            if(IsDisposed)return;
            var opts=env.CreateCoreWebView2ControllerOptions();
            opts.IsInPrivateModeEnabled=true;
            await view.EnsureCoreWebView2Async(env,opts);
            if(IsDisposed)return;
            var web=view.CoreWebView2;
            web.Settings.AreDevToolsEnabled=false;
            web.Settings.AreHostObjectsAllowed=false;
            web.Settings.IsStatusBarEnabled=false;
            web.NewWindowRequested+=(s,a)=>{
                a.Handled=true;
                if(!a.IsUserInitiated||origin==null||!a.Uri.StartsWith(origin+"/download/",StringComparison.Ordinal))return;
                var key=a.Uri.Substring(origin.Length+10);
                if(System.Text.RegularExpressions.Regex.IsMatch(key,@"\A(movie|tv)_[0-9]{1,14}\z"))Download?.Invoke(key);
            };
            web.DownloadStarting+=(s,a)=>a.Cancel=true;
            web.Settings.AreDefaultContextMenusEnabled=false;
            web.Settings.AreBrowserAcceleratorKeysEnabled=false;
            web.NavigationStarting+=(s,a)=>{
                a.Cancel=origin==null||!Uri.TryCreate(a.Uri,UriKind.Absolute,out var u)||u.GetLeftPart(UriPartial.Query)!=origin+"/";
            };
            web.PermissionRequested+=(s,a)=>a.State=CoreWebView2PermissionState.Deny;
            web.ContainsFullScreenElementChanged+=(s,a)=>Mode?.Invoke(web.ContainsFullScreenElement);
            web.WebMessageReceived+=(s,a)=>{
                if(origin==null||!a.Source.StartsWith(origin+"/",StringComparison.Ordinal)||a.WebMessageAsJson.Length>32768)return;
                if(a.WebMessageAsJson=="\"close\""){BeginInvoke((Action)Close);return;}
                if(!a.WebMessageAsJson.StartsWith("\"",StringComparison.Ordinal))return;
                string value=a.TryGetWebMessageAsString();
                if(value.StartsWith("query:",StringComparison.Ordinal))Query?.Invoke(value.Substring(6));
                if(System.Text.RegularExpressions.Regex.IsMatch(value,@"\Aattach:[a-zA-Z0-9_-]{16}\z"))AttachFile?.Invoke(value.Substring(7));
            };
            var flags=playlist==null?"-auto":"-auto -saved";
#if QA
            flags+=" -test-port";
#endif
            var exe=Path.Combine(App.Bin,"LampaRoom.exe");
            App.Install("LampaRoom.exe",exe);
            helper=Process.Start(new ProcessStartInfo(exe,flags){
                UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,
                RedirectStandardOutput=true,WorkingDirectory=App.Bin
            });
            if(playlist!=null){
                var bytes=Encoding.UTF8.GetBytes(playlist+"\n");
                helper.StandardInput.BaseStream.Write(bytes,0,bytes.Length);
                helper.StandardInput.BaseStream.Flush();
            }
            var pending=helper.StandardOutput.ReadLineAsync();
            if(await Task.WhenAny(pending,Task.Delay(8000))!=pending)throw new Exception("Сервер не ответил.");
            var target=await pending;
            if(target==null||!target.StartsWith("http://127.0.0.1:",StringComparison.Ordinal))throw new Exception("Не удалось создать комнату в этой сети.");
            if(IsDisposed)return;
            origin=new Uri(target).GetLeftPart(UriPartial.Authority);
            if(voices!=null){
                await web.AddScriptToExecuteOnDocumentCreatedAsync("if (window.top===window) window.iskraVoices=["+string.Join(",",voices)+"];");
                if(IsDisposed)return;
            }
            await web.AddScriptToExecuteOnDocumentCreatedAsync("document.addEventListener('DOMContentLoaded',()=>{"+Appearance.Script+"\n},{once:true});");
            if(!IsDisposed){web.Navigate(target);view.Focus();}
        }catch(Exception err){if(!IsDisposed){App.ShowError(err.GetBaseException().Message);Close();}}
    }
    void StopHelper(){
        if(helper==null)return;
        try{helper.StandardInput.Close();if(!helper.WaitForExit(1000))helper.Kill();}catch{}
        helper.Dispose();helper=null;
    }
    internal void Close(){if(!IsDisposed)Dispose();}
    protected override void Dispose(bool disposing){
        if(disposing)StopHelper();
        base.Dispose(disposing);
    }
}
