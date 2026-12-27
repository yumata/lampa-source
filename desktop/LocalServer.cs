using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// Only the isolated startup window can change the endpoint or select a program.
// A newly selected file remains inert until a successful, explicitly remembered launch.
internal sealed class LocalServer {
#if CHECKSTART
    // Startup tests never touch a running installation on port 8090.
    static readonly int LocalPort=int.Parse(Environment.GetEnvironmentVariable("ISKRA_QA_PORT") ?? "18091");
#else
    const int LocalPort=8090;
#endif
    internal static readonly string Local="http://127.0.0.1:"+LocalPort;
    internal sealed class Choice {
        public string Address { get; set; }
        public string File { get; set; }
        public string Digest { get; set; }
        public bool UseFile { get; set; }
        public bool? Auto { get; set; }
        public bool Pending { get; set; }
    }
    readonly string settings;
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 16384 };
    internal Choice Saved { get; private set; } = new Choice { Address = Local };
    internal string Endpoint { get; private set; } = "";
    public bool Enabled => Endpoint.Length != 0;
    public bool External => Enabled && child == null;
    public bool Running => child != null && !child.HasExited;
    public bool Busy { get; private set; }
    public bool Closing;
    public bool AttachOnly { get; private set; }
    public bool CanRestore => AttachOnly || Saved.Auto == true && !Saved.Pending;
    public string RestoreError { get; private set; }
    public string State => !Enabled ? "Не подключён" : External ? "Подключён · "+Endpoint : "Работает на этом ПК";
    Process child;

    public LocalServer(string directory = null) {
        settings = Path.Combine(directory ?? App.Root,"server-choice.json");
        try {
            if(new FileInfo(settings).Length > 16384) return;
            var choice = json.Deserialize<Choice>(File.ReadAllText(settings));
            choice.Address = Normalize(choice.Address);
            if(!Regex.IsMatch(choice.Digest ?? "", "^[A-F0-9]{64}$") || !ValidFileName(choice.File)) {
                if(choice.UseFile)return; // Never silently switch to another origin.
                choice.File = null; choice.Digest = null; choice.UseFile = false;
            }
            // Old URL records were only stored after /echo succeeded. Older file
            // records could also be an abandoned selection from the file picker.
            if(choice.Auto==null && !choice.Pending){
                if(choice.UseFile){choice.Pending=true;AttachOnly=true;}
                else choice.Auto=true;
            }
            Saved = choice;
        } catch (Exception) { /* Missing or invalid preferences never trigger a connection. */ }
    }
    void Save(Choice choice) {
        string tmp=settings+"."+Guid.NewGuid().ToString("N");
        try {
            File.WriteAllText(tmp,json.Serialize(choice),new UTF8Encoding(false));
            if(File.Exists(settings)) File.Replace(tmp,settings,null);
            else File.Move(tmp,settings);
            Saved=choice;AttachOnly=false;
        } finally {if(File.Exists(tmp)) File.Delete(tmp);}
    }
    // Selecting a file is a preference. Starting it still requires a separate click.
    public async Task<string> RememberFile(string path) {
        if(Busy || Enabled || Closing)throw new InvalidOperationException("Дождитесь завершения подключения.");
        Busy=true;
        try {
            var digest=await Task.Run(()=>Fingerprint(path));
            if(!Closing)Save(new Choice{Address=Saved.Address,File=path,Digest=digest,UseFile=true,Pending=true});
            return digest;
        } finally { Busy=false; }
    }
    public void SetAuto(bool enabled) {
        if(Busy || Closing || !Enabled)return;
        if(AttachOnly){
            Save(new Choice{Address=Local,File=Saved.File,Digest=Saved.Digest,Auto=enabled});
            return;
        }
        if(Saved.Pending)return;
        Save(new Choice { Address=Saved.Address, File=Saved.File, Digest=Saved.Digest,
            UseFile=Saved.UseFile, Auto=enabled });
    }
    public async Task Restore() {
        if(!CanRestore || Busy || Enabled || Closing)return;
        RestoreError=null;
        try {
            if(AttachOnly){
                // A legacy file selection could have been cancelled. Reuse a
                // running service, but never execute the file on this basis.
                Busy=true;
                try{
                    string status=await Task.Run(()=>LocalStatus());
                    if(Closing)return;
                    if(status=="ready")Endpoint=Local;
                    else if(status=="offline")RestoreError="Один раз подтвердите запуск выбранного файла.";
                    else Check(status);
                }finally{Busy=false;}
                return;
            }
            if(Saved.UseFile) await Start(Saved.File,Saved.Digest,true);
            else await Connect(Saved.Address,true);
        } catch(Exception err) {
            RestoreError=err.GetBaseException().Message;
        }
    }
    public void Forget() {
        if(Busy || Enabled) return;
        if(File.Exists(settings)) File.Delete(settings);
        Saved=new Choice { Address=Local };AttachOnly=false;
    }

    internal static string Normalize(string value) {
        var raw=(value ?? "").Trim();
        var invalid=new ArgumentException("Введите адрес сервера без пароля и пути. Например, 192.168.1.5:8090");
        if(raw.Length==0 || raw.Length>420 || Regex.IsMatch(raw,@"[\s\\@?#%]")) throw invalid;
        bool bare=!raw.Contains("://");
        if(bare) raw="http://"+raw;
        if(!Regex.IsMatch(raw,@"\Ahttps?://(?:[a-z0-9._-]+|\[[0-9a-f:]+\])(?::[0-9]{1,5})?/?\z",RegexOptions.IgnoreCase)
            || !Uri.TryCreate(raw,UriKind.Absolute,out var uri) || uri.Port<=0
            || uri.HostNameType==UriHostNameType.Unknown || uri.HostNameType==UriHostNameType.Basic) throw invalid;
        if(bare && !Regex.IsMatch(raw,@":\d+/?$")) uri=new UriBuilder(uri){Port=8090}.Uri;
        if(uri.IsLoopback && uri.Port==8181) throw invalid;
        if(uri.HostNameType==UriHostNameType.IPv6){
            var ip=IPAddress.Parse(uri.Host.Trim('[',']'));
            return uri.Scheme+"://["+ip+"]"+(uri.IsDefaultPort?"":":"+uri.Port);
        }
        return uri.GetLeftPart(UriPartial.Authority);
    }

    internal static bool ValidFileName(string path) {
        return !string.IsNullOrEmpty(path) && Regex.IsMatch(path,@"\A[A-Za-z]:\\[^:\r\n""]+\z") &&
            Regex.IsMatch(Path.GetFileName(path),@"\A(?:Server|Torr?Server[-a-zA-Z0-9_. ()]*)\.exe\z",RegexOptions.IgnoreCase);
    }
    static FileStream OpenProgram(string path) {
        if(!ValidFileName(path) || !string.Equals(path,Path.GetFullPath(path),StringComparison.OrdinalIgnoreCase) ||
           new DriveInfo(Path.GetPathRoot(path)).DriveType!=DriveType.Fixed)
            throw new IOException("Выберите Server для Windows на локальном диске.");
        if(!File.Exists(path)) throw new IOException("Файл не найден. Выберите Server заново.");
        for(FileSystemInfo f = new FileInfo(path); f!=null; f=f is FileInfo file ? file.Directory : ((DirectoryInfo)f).Parent)
            if((f.Attributes & FileAttributes.ReparsePoint)!=0) throw new IOException("Выберите сам файл вместо ссылки.");
        return new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
    }
    public static string Fingerprint(string path) {
        using(var file=OpenProgram(path))return App.Digest(file);
    }

    // A refused TCP connect on Windows can take longer than a short HTTP
    // timeout. Test an exclusive loopback bind without listening. A busy port
    // must answer /echo before the app uses it. Never launch over another service.
    static string LocalStatus() {
        using(var socket=new Socket(AddressFamily.InterNetwork,SocketType.Stream,ProtocolType.Tcp)){
            try{
                socket.ExclusiveAddressUse=true;
                socket.Bind(new IPEndPoint(IPAddress.Loopback,LocalPort));
                return "offline";
            }catch(SocketException){}
        }
        string status=Probe(Local,2500);
        return status=="offline"?"timeout":status;
    }
    // Only a user-selected origin is tested. Never follow redirects or send credentials.
    static string Probe(string address,int timeout=4200) {
        var req=(HttpWebRequest)WebRequest.Create(address+"/echo");
        req.Proxy=null;req.Timeout=timeout;req.ReadWriteTimeout=timeout;req.AllowAutoRedirect=false;
        req.KeepAlive=false;req.UseDefaultCredentials=false;
        try {
            using(var resp=(HttpWebResponse)req.GetResponse())
            using(var reader=new StreamReader(resp.GetResponseStream())){
                var buf=new char[128];
                int n=reader.ReadBlock(buf,0,buf.Length);
                return resp.StatusCode==HttpStatusCode.OK &&
                    Regex.IsMatch(new string(buf,0,n).Trim(),@"\AMatriX(?:[.\s-]|$)",RegexOptions.IgnoreCase) ? "ready" : "other";
            }
        } catch(WebException ex) {
            using(var response=ex.Response as HttpWebResponse){
                if(response!=null)return response.StatusCode==HttpStatusCode.Unauthorized?"auth":"other";
                return ex.Status==WebExceptionStatus.ConnectFailure?"offline":"timeout";
            }
        }
    }
    static void Check(string status) {
        if(status=="auth")throw new IOException("Сервер требует пароль. Подключение с авторизацией пока не поддерживается.");
        if(status=="other")throw new IOException("Server не найден по этому адресу. Проверьте порт.");
        if(status!="ready")throw new IOException("Нет ответа. Проверьте адрес и убедитесь, что Server запущен.");
    }
    public async Task Connect(string input,bool remember=true) {
        if(Busy || Enabled || Closing)return;
        var address=Normalize(input);
        Busy=true;
        try {
            Check(await Task.Run(()=>Probe(address)));
            if(Closing)return;
            if(Saved.UseFile || Saved.Address!=address || Saved.Auto!=remember || Saved.Pending)
                Save(new Choice{Address=address, File=Saved.File,Digest=Saved.Digest,Auto=remember});
            Endpoint=address;
        } finally { Busy=false; }
    }
    public async Task Start(string path,string expected,bool remember=true) {
        if(Busy || Enabled || Closing)return;
        Busy=true;
        try {
            using(var file=OpenProgram(path)){
                var digest=await Task.Run(()=>App.Digest(file));
                if(digest!=expected)throw new IOException("Файл изменился. Выберите его заново, если доверяете обновлению.");
                var status=await Task.Run(()=>LocalStatus());
                if(Closing)return;
                if(status=="offline"){
                    Directory.CreateDirectory(App.Data);
                    var info=new ProcessStartInfo(path,"--ip 127.0.0.1 --port "+LocalPort+" --path \""+App.Data+"\""){
                        WorkingDirectory=App.Data,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden
                    };
                    child=Process.Start(info);
                    var deadline=Stopwatch.StartNew();
                    while(!Closing && Running && deadline.ElapsedMilliseconds<11500){
                        await Task.Delay(280);
                        status=await Task.Run(()=>Probe(Local,850));
                        if(status=="ready")break;
                    }
                    if(!Running)throw new IOException("Программа завершилась. Проверьте выбранный файл Server.");
                }
                if(Closing){Stop();return;}
                Check(status);
                if(!Saved.UseFile || Saved.File!=path || Saved.Digest!=digest || Saved.Auto!=remember || Saved.Pending)
                    Save(new Choice{Address=Saved.Address,File=path,Digest=digest,UseFile=true,Auto=remember});
                Endpoint=Local;
            }
        } catch {Stop();throw;}
        finally {Busy=false;}
    }
    public void Stop(){
        Endpoint="";
        var own=child;child=null;
        if(own==null)return;
        try{
            if(!own.HasExited){
                try {
                    var req=(HttpWebRequest)WebRequest.Create(Local+"/shutdown");
                    req.Proxy=null;req.Timeout=800;req.AllowAutoRedirect=false;
                    using(req.GetResponse()){}
                } catch(WebException){}
                if(!own.WaitForExit(2000))own.Kill();
            }
        } catch(InvalidOperationException){}finally{own.Dispose();}
    }
}
