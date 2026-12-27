using System;
using System.IO;
using System.IO.Compression;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Drawing;
using System.Threading.Tasks;
using System.Diagnostics;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class PlayerWindow : Form {
    const string Origin="http://localhost:8181";
    readonly System.Windows.Forms.Timer monitor=new System.Windows.Forms.Timer{Interval=4500};
    readonly LocalServer server;
    readonly WebView2 browser=new WebView2();
    readonly Label splash=new Label {Dock=DockStyle.Fill,Text="",TextAlign=ContentAlignment.MiddleCenter,Font=new Font("Segoe UI",16,FontStyle.Regular),ForeColor=Color.White};
    readonly Dictionary<string,ZipArchiveEntry> files=new Dictionary<string,ZipArchiveEntry>(StringComparer.Ordinal);
    readonly ContextMenuStrip menu=new ContextMenuStrip();
    readonly ToolStripMenuItem runServer=new ToolStripMenuItem("Управление Server…");
    readonly ToolStripMenuItem status=new ToolStripMenuItem("Запуск…"){Enabled=false};
    CoreWebView2 web;
    bool full,manual,closing;
    Rectangle restored;
    FormWindowState previous;
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd,int a,ref int v,int bytes);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);

    public PlayerWindow(LocalServer service,WindowLayout layout) {
        server=service;
        Text=App.Title;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        layout.Apply(this);
#if DEVICE_TEST || CHECKSTART
        Opacity=0;ShowInTaskbar=false;
#endif
        BackColor=Appearance.ColorAt(2);
        browser.Dock=DockStyle.Fill;
        browser.DefaultBackgroundColor=BackColor;
        browser.AllowExternalDrop=false;
        Controls.Add(browser); Controls.Add(splash);splash.BringToFront();
        menu.Font=new Font("Segoe UI",10);
        menu.AutoClose=true;
        menu.BackColor=Appearance.ColorAt(3);
        menu.ForeColor=Color.White;
        menu.Renderer=new ToolStripProfessionalRenderer(new MenuColors()){RoundedEdges=false};
        menu.Padding=new Padding(3,6,3,6);
        menu.Items.Add("На весь экран\tF11",null,(s,e)=>SetManual(!full));
        menu.Items.Add("Обновить\tCtrl+R",null,(s,e)=>web?.Reload());

        menu.Items.Add("Папка загрузок…",null,(s,e)=>ChooseFolder());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Добавить плагин из файла…",null,async(s,e)=>await Import());
        menu.Items.Add("Папка плагинов",null,(s,e)=>Folder(App.Plugins));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(status);
        menu.Items.Add(runServer);
        monitor.Tick+=(s,e)=>{
            if(server.Enabled&&!server.External&&!server.Running&&!promptOpen)DisconnectServer();
        };
        runServer.Click+=(s,e)=>ServerPrompt();
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("О приложении",null,(s,e)=>MessageBox.Show(this,
            "ISKRA 5.2.1   ·   Windows x64\nLampa 3.5.5   ·   Внешний Server\n\nF10    Меню приложения\nF11    Полный экран\nCtrl+R    Обновить\n\nПрофиль и данные\n"+App.Root,App.Title,MessageBoxButtons.OK,MessageBoxIcon.Information));
        menu.Items.Add("Лицензии и исходные проекты",null,(s,e)=>Folder(Path.Combine(App.Root,"Licenses")));
        menu.Items.Add("Выйти\tAlt+F4",null,(s,e)=>Close());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Закрыть меню\tEsc",null,(s,e)=>MenuClose());
        foreach(ToolStripItem item in menu.Items) if(item is ToolStripMenuItem) item.Padding=new Padding(4,5,8,5);
        menu.Closed+=(s,e)=>{if(!closing && Form.ActiveForm==this)browser.Focus();};
        menu.KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape||e.KeyCode==Keys.F10){e.Handled=true;MenuClose();}};
        Deactivate+=(s,e)=>{if(menu.Visible)MenuClose();};
    }
    static void Folder(string dir){Process.Start(new ProcessStartInfo("explorer.exe","\""+dir+"\""){UseShellExecute=true});}
    sealed class MenuColors:ProfessionalColorTable{
        static Color Base=>Appearance.ColorAt(3);
        public override Color ToolStripDropDownBackground=>Base;
        public override Color ImageMarginGradientBegin=>Base;
        public override Color ImageMarginGradientMiddle=>Base;
        public override Color ImageMarginGradientEnd=>Base;
        public override Color MenuItemSelected=>Appearance.ColorAt(4);
        public override Color MenuItemBorder=>MenuItemSelected;
        public override Color MenuBorder=>MenuItemSelected;
        public override Color SeparatorDark=>MenuItemSelected;
        public override Color SeparatorLight=>Base;
    }
    bool promptOpen;
    void ServerState(){
        if(!closing)web?.PostWebMessageAsJson(json.Serialize(new {library="server",data=server.Endpoint}));
    }
    void DisconnectServer(){
        try{
            if(library!=null&&!library.HasExited)WriteLibrary("{\"Cmd\":\"torOff\"}");
        }catch(IOException){}catch(InvalidOperationException){}
        server.Stop();ServerState();
    }
    void ServerPrompt(){
        if(closing||promptOpen||server.Busy)return;
        promptOpen=true;
        try{
            var enabled=server.Enabled;
            var layout=new WindowLayout();
            layout.Capture(this);
            using(var prompt=new ServerWindow(server,layout,false)){
                if(prompt.ShowDialog(this)==DialogResult.Yes){DisconnectServer();return;}
            }
            if(closing)return;
            if(!enabled&&server.Enabled&&library!=null&&!library.HasExited)EnableLibraryServer();
            ServerState();
        }catch(Exception err){if(!closing)App.ShowError(err.GetBaseException().Message);}
        finally{promptOpen=false;}
    }
    void MenuClose(){if(!closing && menu.Visible)menu.Close(ToolStripDropDownCloseReason.CloseCalled);}
    void MenuOpen(){
        if(closing)return;
        if(menu.Visible){MenuClose();return;}
        status.Text="Server   ·   "+server.State;
        runServer.Checked=server.Enabled;runServer.Enabled=!server.Busy;
        menu.Items[0].Text=(full?"Выйти из полного экрана":"На весь экран")+"\tF11";
        menu.Show(this,new Point(Math.Max(0,ClientSize.Width-menu.PreferredSize.Width-14),44));
    }
    async Task Import(){
        try {
            if(web==null || await web.ExecuteScriptAsync("!!window.appready")!="true") {App.ShowError("Дождитесь запуска приложения.");return;}
            using(var picker=new OpenFileDialog {Title="Выберите плагин Lampa",Filter="JavaScript (*.js)|*.js",CheckFileExists=true}) {
                if(picker.ShowDialog(this)!=DialogResult.OK)return;
                var name=Path.GetFileName(picker.FileName);
                if(!System.Text.RegularExpressions.Regex.IsMatch(name,@"^[a-zA-Z0-9_-][a-zA-Z0-9._-]*\.js$") || name.Equals("modification.js",StringComparison.OrdinalIgnoreCase))
                    throw new Exception("Используйте имя вида plugin.js с латинскими буквами. Имя modification.js занято.");
                var target=Path.Combine(App.Plugins,name);
                var question=(File.Exists(target)?"Обновить":"Установить")+" "+name+"?\n\nПлагин получит доступ к данным Lampa. Продолжайте, только если доверяете его автору.";
                if(MessageBox.Show(this,question,App.Title,MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
                if(!string.Equals(picker.FileName,target,StringComparison.OrdinalIgnoreCase))File.Copy(picker.FileName,target,true);
                await web.ExecuteScriptAsync("(()=>{let url=location.origin+'/plugins/"+name+"';let list=Lampa.Storage.get('plugins','[]');let p=list.find(x=>x.url===url);if(p){p.status=1;Lampa.Storage.set('plugins',list)}else Lampa.Plugins.add({url,status:1})})()");
                web.Reload();
            }
        }catch(Exception e){App.ShowError(e.GetBaseException().Message);}
    }
    protected override void WndProc(ref Message msg){
        if(msg.Msg==App.Activate && App.Activate!=0){if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;SetForegroundWindow(Handle);return;}
        base.WndProc(ref msg);
    }
    protected override void OnHandleCreated(EventArgs e){
        base.OnHandleCreated(e);int mode=1;DwmSetWindowAttribute(Handle,20,ref mode,4);
    }
    void SetManual(bool enabled){
        manual=enabled;
        if(!enabled && web!=null && web.ContainsFullScreenElement) _=web.ExecuteScriptAsync("if(document.fullscreenElement)document.exitFullscreen()");
        Fullscreen(enabled);
    }
    void Fullscreen(bool value){
        if(full==value || closing)return;
        full=value;
        if(full) {
            var screen=Screen.FromControl(this);
            previous=WindowState;restored=previous==FormWindowState.Normal?Bounds:RestoreBounds;
            WindowState=FormWindowState.Normal;FormBorderStyle=FormBorderStyle.None;Bounds=screen.Bounds;
        } else {
            FormBorderStyle=FormBorderStyle.Sizable;Bounds=restored;WindowState=previous;
        }
    }
    // WebView2 requests are handled on the UI thread. Keep only the ZIP index between requests.
    ZipArchive bundle;
    void LoadFiles(){
        bundle=new ZipArchive(App.Resource("web.zip"),ZipArchiveMode.Read);
        foreach(var entry in bundle.Entries)files["/"+entry.FullName.Replace('\\','/')]=entry;
    }
    bool ReadEntry(string name,out byte[] bytes){
        bytes=null;
        if(!files.TryGetValue(name,out var entry))return false;
        bytes=new byte[checked((int)entry.Length)];
        using(var data=entry.Open()){
            int count=0;
            while(count<bytes.Length){
                int n=data.Read(bytes,count,bytes.Length-count);
                if(n<=0)throw new InvalidDataException("Incomplete web resource");
                count+=n;
            }
        }
        return true;
    }
    static string Mime(string name){
        switch(Path.GetExtension(name).ToLowerInvariant()){
            case ".html":return "text/html; charset=utf-8";
            case ".css":return "text/css; charset=utf-8";
            case ".js":return "text/javascript; charset=utf-8";
            case ".svg":return "image/svg+xml";
            case ".json":return "application/json";
            case ".webmanifest":return "application/manifest+json";
            case ".png":return "image/png";
            case ".jpg":return "image/jpeg";
            case ".ico":return "image/x-icon";
            case ".ogg":return "audio/ogg";
            case ".wasm":return "application/wasm";
            case ".woff":return "font/woff";
            case ".woff2":return "font/woff2";
            case ".ttf":return "font/ttf";
            default:return "application/octet-stream";
        }
    }
    void Respond(object sender,CoreWebView2WebResourceRequestedEventArgs e){
        var uri=new Uri(e.Request.Uri);
        if(uri.GetLeftPart(UriPartial.Authority)!=Origin)return;
        string name=uri.AbsolutePath;
        if(name=="/session.js"){
            string endpoint=server.Endpoint;
#if QA && !CHECKSTART
            endpoint="http://127.0.0.1:18090";
#endif
            var script="window.iskraUpdateTarget='win-x64';window.iskraDeviceHost=true;window.iskraLook='"+Appearance.Value+"';window.iskraEndpoint="+json.Serialize(endpoint)+";";
            e.Response=web.Environment.CreateWebResourceResponse(new MemoryStream(System.Text.Encoding.UTF8.GetBytes(script)),200,"OK","Content-Type: application/javascript\r\nCache-Control: no-store");
            return;
        }
        if(name=="/")name="/index.html";
        byte[] bytes=null;
        if(e.Request.Method=="GET"||e.Request.Method=="HEAD"){
            if(!ReadEntry(name,out bytes) && System.Text.RegularExpressions.Regex.IsMatch(name,@"^/plugins/[A-Za-z0-9_-][A-Za-z0-9._-]*\.js$")){
                try {
                    var path=Path.Combine(App.Plugins,Path.GetFileName(name));
                    if(File.Exists(path) && (File.GetAttributes(path)&FileAttributes.ReparsePoint)==0)bytes=File.ReadAllBytes(path);
                }catch(IOException){}catch(UnauthorizedAccessException){}
            }
        }
        bool ok=bytes!=null;
        e.Response=web.Environment.CreateWebResourceResponse(new MemoryStream(ok&&e.Request.Method!="HEAD"?bytes:Array.Empty<byte>(),false),
            ok?200:404,ok?"OK":"Not Found","Content-Type: "+Mime(name)+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: SAMEORIGIN");
    }
    void External(string url){
        if(!Uri.TryCreate(url,UriKind.Absolute,out var uri) || (uri.Scheme!="https"&&uri.Scheme!="http") || !string.IsNullOrEmpty(uri.UserInfo))return;
        if(MessageBox.Show(this,"Открыть во внешнем браузере?\n\n"+uri.Host,App.Title,MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
        try{Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});}catch(Exception ex){App.ShowError(ex.Message);}
    }
    protected override async void OnShown(EventArgs e){
        base.OnShown(e);
        try {
#if CHECKSTART
            WatchStartup();
#endif
#if !QA || CHECKSTART
            if(server.CanRestore){
                splash.Text="Подключаем Server…";
                await server.Restore();
                if(closing)return;
                splash.Text="";
            }
            if(!server.Enabled){
                // Keep the taskbar window and activation across the transition.
                // The isolated prompt has its own WebView2 profile and no plugins.
                using(var prompt=new ServerWindow(server,null,true)){
                    promptOpen=true;
                    bool proceed=await prompt.ShowInside(this);
                    promptOpen=false;
                    if(closing)return;
                    if(!proceed){ Close();return; }
                }
            }
#endif
            LoadFiles();
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(App.Root,"Profile"));
            if(closing)return;
            await browser.EnsureCoreWebView2Async(env);
            if(closing)return;
            web=browser.CoreWebView2;
            web.Settings.AreHostObjectsAllowed=false;
            web.Settings.IsStatusBarEnabled=false;
            web.Settings.AreDevToolsEnabled=false;
            web.Settings.AreDefaultContextMenusEnabled=false;
            web.Settings.IsZoomControlEnabled=false;
            web.AddWebResourceRequestedFilter(Origin+"/*",CoreWebView2WebResourceContext.All);
            web.AddWebResourceRequestedFilter("http://127.0.0.1:8090/*",CoreWebView2WebResourceContext.All);
            web.AddWebResourceRequestedFilter("http://localhost:8090/*",CoreWebView2WebResourceContext.All);
            web.WebResourceRequested+=(s,a)=>{
                var uri=new Uri(a.Request.Uri);
                if(uri.IsLoopback&&uri.Port==8090&&!server.Enabled)
                    a.Response=web.Environment.CreateWebResourceResponse(new MemoryStream(),503,"Server disabled","Cache-Control: no-store");
                else Respond(s,a);
            };
            web.WebMessageReceived+=(s,args)=>{
                if(closing||!args.Source.StartsWith(Origin+"/",StringComparison.Ordinal))return;
                if(args.WebMessageAsJson.StartsWith("\"roomResult:",StringComparison.Ordinal)){
                    room?.Reply(args.TryGetWebMessageAsString().Substring(11));return;
                }
                if(args.WebMessageAsJson=="\"devices:networks\""){DeviceOptions();return;}
                if(args.WebMessageAsJson=="\"devices:stop\""){StopDevices();SendDevices("stopped");return;}
                if(args.WebMessageAsJson.StartsWith("\"theme:",StringComparison.Ordinal)){
                    try{
                        Appearance.Save(args.TryGetWebMessageAsString().Substring(6));
                        BackColor=browser.DefaultBackgroundColor=Appearance.ColorAt(2);
                        menu.BackColor=Appearance.ColorAt(3);
                    }catch(Exception ex){LibraryError(ex.Message);}
                    return;
                }
                if(args.WebMessageAsJson=="\"desktop-menu\"")BeginInvoke((Action)MenuOpen);
                if(args.WebMessageAsJson=="\"watch-together\"")BeginInvoke((Action)PickRoomFiles);
                if(args.WebMessageAsJson.StartsWith("\"lib:",StringComparison.Ordinal)) {
                    var payload=args.WebMessageAsJson;
                    BeginInvoke((Action)(()=>LibraryMessage(payload)));
                }
                if(args.WebMessageAsJson=="\"dismiss-menu\"" && menu.Visible)BeginInvoke((Action)MenuClose);
            };
            web.ProcessFailed+=(s,args)=>{if(args.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited||args.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited)StopDevices();};
            web.NavigationStarting+=(s,args)=>{
                if(args.Uri.StartsWith(Origin+"/",StringComparison.Ordinal))StopDevices();
                if(!args.Uri.StartsWith(Origin+"/",StringComparison.Ordinal)){
                    args.Cancel=true;
                    var link=args.Uri;
                    if(args.IsUserInitiated)BeginInvoke((Action)(()=>External(link)));
                }
            };
            web.NewWindowRequested+=(s,args)=>{
                args.Handled=true;
                const string upgrade=Origin+"/app-update/";
                if(args.Uri.StartsWith(upgrade,StringComparison.Ordinal)){
                    var version=args.Uri.Substring(upgrade.Length);
                    if(!args.IsUserInitiated || closing || args.OriginalSourceFrameInfo?.Source?.StartsWith(Origin+"/",StringComparison.Ordinal)!=true ||
                        !System.Text.RegularExpressions.Regex.IsMatch(version,@"^\d{1,5}\.\d{1,5}\.\d{1,5}\z") ||
                        !Version.TryParse(version+".0",out var next) || next<=typeof(PlayerWindow).Assembly.GetName().Version)return;
                    var url="https://github.com/CyberRat-blip/ISKRA/releases/download/v"+version+"/ISKRA-Devices-"+version+"-win-x64.exe";
                    BeginInvoke((Action)(()=>{
                        try{Process.Start(new ProcessStartInfo(url){UseShellExecute=true});}
                        catch(Exception){App.ShowError("Не удалось открыть браузер для загрузки ISKRA.");}
                    }));
                    return;
                }
                if(args.Uri==Origin+"/server"){
                    if(args.IsUserInitiated&&!closing)BeginInvoke((Action)ServerPrompt);
                    return;
                }
                const string devicesUrl=Origin+"/devices/open/";
                if(args.Uri.StartsWith(devicesUrl,StringComparison.Ordinal)){
                    if(args.IsUserInitiated&&!closing && args.OriginalSourceFrameInfo?.Source?.StartsWith(Origin+"/",StringComparison.Ordinal)==true){
                        string address=args.Uri.Substring(devicesUrl.Length);
                        BeginInvoke((Action)(async()=>await StartDevices(address)));
                    }else SendDevices("unavailable");
                    return;
                }
                const string queueUrl=Origin+"/queue/";
                if(args.Uri.StartsWith(queueUrl,StringComparison.Ordinal)){
                    if(args.IsUserInitiated && !closing && Guid.TryParseExact(args.Uri.Substring(queueUrl.Length),"D",out var ticket)){
                        BeginInvoke((Action)(async()=>{
                            try{
                                var payload=await web.ExecuteScriptAsync("window.takeQueueSelection('"+ticket.ToString("D")+"')");
                                if(!closing&&payload.StartsWith("\"lib:",StringComparison.Ordinal))LibraryMessage(payload,true);
                            }catch(Exception err){LibraryError(err.Message);}
                        }));
                    }
                    return;
                }
                if(args.Uri==Origin+"/contacts/invite"){
                    if(args.IsUserInitiated && !closing)BeginInvoke((Action)(()=>{
                        try{LibrarySend("{\"Cmd\":\"clubStart\"}");}
                        catch(Exception err){LibraryError(err.Message);}
                    }));
                    return;
                }
                var link=args.Uri;
                if(args.IsUserInitiated)BeginInvoke((Action)(()=>External(link)));
            };
            web.ContainsFullScreenElementChanged+=(s,args)=>Fullscreen(manual||web.ContainsFullScreenElement);
            browser.KeyDown+=(s,k)=>{
                Action work=null;
                if(menu.Visible && k.KeyCode==Keys.Escape)work=MenuClose;
                else if(k.KeyCode==Keys.F11)work=()=>SetManual(!full);
                else if(k.KeyCode==Keys.F10)work=MenuOpen;
                else if(k.KeyCode==Keys.F5 || (k.Control&&k.KeyCode==Keys.R))work=()=>web.Reload();
                else if(k.KeyCode==Keys.Escape && manual)work=()=>SetManual(false);
                if(work!=null){k.Handled=true;k.SuppressKeyPress=true;BeginInvoke(work);}
            };
            web.NavigationCompleted+=(s,a)=>{
                if(a.IsSuccess){splash.Hide();if(Form.ActiveForm==this)browser.Focus();}
                else if(splash.Visible){splash.Text="Ошибка загрузки\n"+a.WebErrorStatus;}
            };
            web.Navigate(Origin+"/");
            if(!closing)monitor.Start();
#if QA
            await Test();
#endif
        } catch(Exception err) {
            if(closing)return;
            var reason=err.GetBaseException().Message;
#if QA
            File.WriteAllText(Path.Combine(App.Root,"error.txt"),err.ToString());Close();
#else
            App.ShowError("Не удалось запустить окно Lampa.\n"+reason+"\n\nПроверьте Microsoft Edge WebView2 Runtime.");Close();
#endif
        }
    }
    protected override void OnFormClosing(FormClosingEventArgs e){
        base.OnFormClosing(e);
        if(e.Cancel||closing)return;
        closing=server.Closing=true;
        monitor.Dispose();StopDevices();room?.Close();Hide();LibraryStop();browser.Dispose();bundle?.Dispose();menu.Dispose();server.Stop();
    }
}
