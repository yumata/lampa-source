using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;

// Run via Build.ps1 -TestConnection. Uses a private loopback stub with a random port.
internal static class ConnectionTest {
    static void Expect(bool ok, string message) {
        if(!ok)throw new Exception(message);
    }
    static async Task Handle(TcpListener listener,string response) {
        using(var client=await listener.AcceptTcpClientAsync())
        using(var stream=client.GetStream())
        using(var input=new StreamReader(stream)){
            Expect((await input.ReadLineAsync()).StartsWith("GET /echo "),"Wrong probe");
            while(!string.IsNullOrEmpty(await input.ReadLineAsync())){}
            var bytes=Encoding.ASCII.GetBytes("HTTP/1.1 "+response);
            await stream.WriteAsync(bytes,0,bytes.Length);
        }
    }
    static async Task Test(){
        Expect(LocalServer.Normalize(" 192.168.1.15 ")=="http://192.168.1.15:8090","default port");
        Expect(LocalServer.Normalize("https://server.example/")=="https://server.example","https origin");
        Expect(LocalServer.Normalize("http://[::1]:9000")=="http://[::1]:9000","IPv6 "+LocalServer.Normalize("http://[::1]:9000"));
        foreach(string input in new[]{"","http://","http://me:pass@host","https://example.org/?token=secret","http://localhost:8181","file:///a","ftp://abc","http://abc/echo","abc:0","abc:65536","//host","http://a\\evil"}) {
            try{LocalServer.Normalize(input);throw new Exception("Accepted invalid address "+input);} catch(ArgumentException){}
        }
        Expect(LocalServer.ValidFileName(@"C:\Films\TorrServer-windows-amd64.exe"),"Windows file");
        Expect(LocalServer.ValidFileName(@"C:\Films\Server.exe") && LocalServer.ValidFileName(@"C:\Films\TorServer.exe"),"Compatible file names");
        Expect(!LocalServer.ValidFileName(@"C:\Apps\ServerManager.exe"),"Unrelated executable");
        Expect(!LocalServer.ValidFileName(@"\\share\TorrServer.exe")&&!LocalServer.ValidFileName(@"C:\Apps\other.exe"),"Invalid file");
        var listener=new TcpListener(IPAddress.Loopback,0);
        listener.Start();
        string dir=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try{
            var address=listener.LocalEndpoint.ToString();
            var svc=new LocalServer(dir);
            await svc.Restore();
            Expect(!svc.Enabled&&!svc.Running&&!listener.Pending()&&!svc.CanRestore,"Startup network activity");
            foreach(string reply in new[]{"302 Moved\r\nLocation: https://example.invalid\r\nContent-Length: 0\r\n\r\n","401 Unauthorized\r\nContent-Length: 0\r\n\r\n","200 OK\r\nContent-Length: 5\r\n\r\nother"}){
                var answer=Handle(listener,reply);
                try {await svc.Connect(address);throw new Exception("Accepted unexpected server");} catch(IOException){}
                await answer;
                Expect(!svc.Enabled&&!svc.Busy && !File.Exists(Path.Combine(dir,"server-choice.json")),"Failed endpoint was saved");
            }
            var success=Handle(listener,"200 OK\r\nContent-Length: 10\r\n\r\nMatriX.153");
            await svc.Connect(address);
            await success;
            Expect(svc.External&&svc.Endpoint=="http://"+address,"Custom port lost");
            svc.Stop();
            var restored=new LocalServer(dir);
            Expect(!restored.Enabled && restored.Saved.Address=="http://"+address && !listener.Pending(),"Reconnected or stopped external server");
            var config=Path.Combine(dir,"server-choice.json");
            success=Handle(listener,"200 OK\r\nContent-Length: 10\r\n\r\nMatriX.153");
            await restored.Restore();
            Expect(restored.Enabled&&restored.External&&restored.CanRestore,"Restart lost connection");
            await success;
            restored.SetAuto(false);
            restored.Stop();
            restored=new LocalServer(dir);
            await restored.Restore();
            Expect(!restored.Enabled&&!listener.Pending()&&!restored.CanRestore,"Reconnect after disconnect");
            success=Handle(listener,"200 OK\r\nContent-Length: 10\r\n\r\nMatriX.153");
            await restored.Connect(address,false);
            await success;
            Expect(!restored.CanRestore,"Connect once persisted");
            restored.SetAuto(true);
            restored.Stop();
            // A successful URL in the old format is enough to restore a connection.
            File.WriteAllText(config,"{\"Address\":\"http://"+address+"\",\"UseFile\":false}");
            restored=new LocalServer(dir);
            Expect(restored.CanRestore,"Legacy address ignored");
            var wrong=Handle(listener,"200 OK\r\nContent-Length: 5\r\n\r\nother");
            await restored.Restore();
            await wrong;
            Expect(!restored.Enabled&&restored.CanRestore&&!string.IsNullOrEmpty(restored.RestoreError),"Restore failure not surfaced");
            restored.Forget();
            Expect(!File.Exists(Path.Combine(dir,"server-choice.json")),"Forget failed");
            string sample=Path.Combine(dir,"Server.exe");
            File.WriteAllText(sample,"test file, not executable");
            try{
                var hash=await restored.RememberFile(sample);
                restored=new LocalServer(dir);
                Expect(restored.Saved.UseFile && restored.Saved.File==sample && restored.Saved.Digest==hash,"File selection lost on restart");
                Expect(!restored.Enabled && !restored.Running,"Remembering the file must not start it");
                await restored.Restore();
                Expect(!restored.CanRestore&&!restored.Enabled,"Unconfirmed executable started");
                File.AppendAllText(sample," v2");
                var saved=restored.Saved;
                saved.Auto=true;saved.Pending=false;
                File.WriteAllText(config,new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(saved));
                restored=new LocalServer(dir);
                await restored.Restore();
                Expect(restored.RestoreError.Contains("изменился")&&!restored.Enabled,"Changed file restored");
                try {await restored.Start(sample,hash);throw new Exception("Accepted changed executable");}
                catch(IOException ex){Expect(ex.Message.Contains("изменился"),ex.Message);}
                File.Delete(sample);
                await restored.Restore();
                Expect(restored.RestoreError.Contains("не найден")&&!restored.Enabled,"Missing file restored");
                try {await restored.Start(sample,hash);throw new Exception("Missing file accepted");}
                catch(IOException ex){Expect(ex.Message.Contains("не найден"),ex.Message);}
                restored.Forget();
                Expect(new LocalServer(dir).Saved.File==null,"Forgotten file restored");
            }finally{File.Delete(sample);}
        }finally{
            listener.Stop();
            if(!File.Exists(Path.Combine(dir,"server-choice.json")))Directory.Delete(dir);
        }
    }
    public static int Main(){
        try{Test().GetAwaiter().GetResult();Console.WriteLine("Connection tests passed");return 0;}
        catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
    }
}
