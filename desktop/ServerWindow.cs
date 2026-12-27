using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class Appearance {
    static string FileName => Path.Combine(App.Root,"appearance.txt");
    static readonly Regex Allowed=new Regex(@"\A(ember|ocean|pine|iris|rose|slate),(?:#[0-9a-fA-F]{6})?(?:,#[0-9a-fA-F]{6}){3}\z");
    public static string Value {get;private set;}=Load();
    static string Load(){
        try {
            string raw=File.ReadAllText(FileName);
            if(Allowed.IsMatch(raw))return raw;
        }catch(IOException){}catch(UnauthorizedAccessException){}
        return "ember,,#121113,#201e21,#302d30";
    }
    public static void Save(string raw){
        if(raw.Length>64||!Allowed.IsMatch(raw))return;
        File.WriteAllText(FileName,raw,new UTF8Encoding(false));Value=raw;
    }
    public static Color ColorAt(int i)=>ColorTranslator.FromHtml(Value.Split(',')[i]);
    public static string Script => "window.iskraLook='"+Value+"';\n"+Encoding.UTF8.GetString(App.Read("palette.js"));
}

// A separate local page. No catalogue code, plugins or network resources are loaded here.
internal sealed class ServerWindow:Form {
    readonly WebView2 view=new WebView2();
    readonly LocalServer server;
    readonly bool initial;
    const string Page="https://start.iskra.invalid/";
    const string Releases="https://github.com/YouROK/TorrServer/releases";
    bool starting;
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd,int a,ref int v,int bytes);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);

    public ServerWindow(LocalServer service,WindowLayout layout,bool startup){
        server=service;initial=startup;
        Text=startup?"ISKRA":"ISKRA   ·   Server";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        if(startup){
            TopLevel=false;FormBorderStyle=FormBorderStyle.None;Dock=DockStyle.Fill;
        } else layout.Apply(this);
        BackColor=view.DefaultBackgroundColor=Appearance.ColorAt(2);
        view.Dock=DockStyle.Fill;view.AllowExternalDrop=false;
        Controls.Add(view);
        FormClosing+=(s,e)=>{
            if(starting&&DialogResult!=DialogResult.OK&&e.CloseReason==CloseReason.UserClosing)e.Cancel=true;
        };
    }
    public Task<bool> ShowInside(Form owner){
        var done=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        Disposed+=(s,e)=>done.TrySetResult(DialogResult==DialogResult.OK);
        owner.Controls.Add(this);
        BringToFront();Show();
        return done.Task;
    }
    void Continue(){
        DialogResult=DialogResult.OK;
        if(initial)Close();
    }
    protected override void OnHandleCreated(EventArgs e){
        base.OnHandleCreated(e);int mode=1;DwmSetWindowAttribute(Handle,20,ref mode,4);
    }
    protected override void WndProc(ref Message m){
        if(m.Msg==App.Activate&&App.Activate!=0){
            if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
            SetForegroundWindow(Handle);return;
        }
        base.WndProc(ref m);
    }
    protected override async void OnShown(EventArgs e){
        base.OnShown(e);
        try{
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(App.Root,"StartupProfile"));
            if(IsDisposed)return;
            await view.EnsureCoreWebView2Async(env);
            if(IsDisposed)return;
            var web=view.CoreWebView2;
            web.Settings.AreHostObjectsAllowed=false;
            web.Settings.AreDefaultContextMenusEnabled=false;
            web.Settings.AreDevToolsEnabled=false;
            web.Settings.AreBrowserAcceleratorKeysEnabled=false;
            web.Settings.IsStatusBarEnabled=false;
            web.Settings.IsZoomControlEnabled=false;
            web.NewWindowRequested+=(s,a)=>a.Handled=true;
            web.PermissionRequested+=(s,a)=>a.State=CoreWebView2PermissionState.Deny;
            web.NavigationStarting+=(s,a)=>a.Cancel=a.Uri!=Page;
            web.WebMessageReceived+=(s,a)=>{
                if(!IsDisposed&&!starting&&a.Source==Page){
                    var action=a.TryGetWebMessageAsString();
                    BeginInvoke((Action)(()=>HandleChoice(action)));
                }
            };
            var html=Encoding.UTF8.GetString(App.Read("start.html"))
                .Replace("/*PALETTE*/",Appearance.Script)
                .Replace("<!--LOGO-->",Encoding.UTF8.GetString(App.Read("iskra.svg")));
            byte[] bytes=Encoding.UTF8.GetBytes(html);
            web.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
            web.WebResourceRequested+=(s,a)=>{
                bool ok=a.Request.Uri==Page&&a.Request.Method=="GET";
                a.Response=env.CreateWebResourceResponse(new MemoryStream(ok?bytes:Array.Empty<byte>()),ok?200:404,ok?"OK":"Not Found","Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
            };
            web.NavigationCompleted+=(s,a)=>{
                if(!a.IsSuccess&&!IsDisposed){
                    App.ShowError("Не удалось отобразить окно запуска. "+a.WebErrorStatus);
                    Close();
                }
            };
            web.Navigate(Page);
        }catch(Exception ex){
            if(!IsDisposed){App.ShowError("Не удалось открыть окно запуска. "+ex.GetBaseException().Message);Close();}
        }
    }
    readonly System.Web.Script.Serialization.JavaScriptSerializer json=new System.Web.Script.Serialization.JavaScriptSerializer();
    string selected,digest;
    void Present(bool chooseFile,bool first=false){
        view.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {
            address=server.Saved.Address, file=selected ?? "", useFile=chooseFile&&!(server.AttachOnly&&server.External),
            connected=server.Endpoint, owned=server.Running, initial=initial,
            first=first, remember=server.Saved.Auto ?? true, saved=server.Saved.Auto!=null,
            problem=initial&&first ? server.RestoreError : null
        }));
    }
    async void HandleChoice(string action){
        if(IsDisposed||starting||action==null)return;
        try{
            switch(action){
                case "ready":
                    selected=server.Saved.File;digest=server.Saved.Digest;
                    Present(server.Saved.UseFile,true);return;
                case "skip": Continue();return;
                case "auto:on": case "auto:off":
                    if(!initial&&server.Enabled)server.SetAuto(action=="auto:on");
                    Present(server.Saved.UseFile);return;
                case "help":
                    Process.Start(new ProcessStartInfo(Releases+"/latest"){UseShellExecute=true});return;
                case "forget":
                    server.Forget();selected=digest=null;Present(false);return;
                case "stop":
                    if(!initial&&server.Enabled){server.SetAuto(false);DialogResult=DialogResult.Yes;}
                    return;
                case "choose":
                    if(server.Enabled)return;
                    starting=true;
                    using(var picker=new OpenFileDialog{
                        Title="Выберите Server для Windows", Filter="Server (*.exe)|Server.exe;TorServer*.exe;TorrServer*.exe",
                        CheckFileExists=true,Multiselect=false,RestoreDirectory=true,DereferenceLinks=false
                    }){
                        if(picker.ShowDialog(this)==DialogResult.OK){
                            string file=picker.FileName;
                            digest=await server.RememberFile(file);
                            selected=file;
                        }
                    }
                    if(!IsDisposed)Present(true);
                    return;
                case "launch": case "launch-once":
                    if(server.Enabled||selected==null)return;
                    starting=true;
                    await server.Start(selected,digest,action=="launch");
                    break;
                default:
                    bool once=action.StartsWith("once:",StringComparison.Ordinal);
                    if((!once&&!action.StartsWith("connect:",StringComparison.Ordinal))||server.Enabled)return;
                    starting=true;
                    await server.Connect(action.Substring(once?5:8),!once);
                    break;
            }
            if(!IsDisposed&&server.Enabled) Continue();
        }catch(Exception err){
            if(!IsDisposed)view.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {error=err.GetBaseException().Message}));
        }finally{starting=false;}
    }

}
