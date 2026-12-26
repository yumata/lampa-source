using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Collections.Generic;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Drawing;

[assembly: AssemblyTitle("ISKRA")]
[assembly: AssemblyProduct("ISKRA")]
[assembly: AssemblyDescription("Lampa 3.5.5 • Windows x64")]
[assembly: AssemblyVersion("5.1.1.0")]
[assembly: AssemblyFileVersion("5.1.1.0")]

internal static class App {
    public const string Title = "ISKRA";
    public static readonly string Root =
#if QA
        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "TestProfile");
#else
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LampaDesktop");
#endif
    public static readonly string Plugins = Path.Combine(Root,"Plugins");
    public static readonly string Bin = Path.Combine(Root,"Runtime");
    public static readonly string Data = Path.Combine(Root,"TorrServer");
    public static readonly int Activate = RegisterWindowMessage("LampaDesktop.6517D621.Activate");
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int RegisterWindowMessage(string name);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd,int msg,IntPtr w,IntPtr l);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr mode);

    public static Stream Resource(string key) {
        return Assembly.GetExecutingAssembly().GetManifestResourceStream(key) ?? throw new IOException("Нет ресурса " + key);
    }
    public static byte[] Read(string key) {
        using(var stream=Resource(key)) using(var output=new MemoryStream()) {
            stream.CopyTo(output); return output.ToArray();
        }
    }
    static Assembly Resolve(object sender, ResolveEventArgs e) {
        var name = new AssemblyName(e.Name).Name;
        if (name=="Microsoft.Web.WebView2.Core" || name=="Microsoft.Web.WebView2.WinForms")
            return Assembly.Load(Read(name+".dll"));
        return null;
    }
    internal static string Digest(Stream input) {
        using(var hash=SHA256.Create()) return BitConverter.ToString(hash.ComputeHash(input)).Replace("-","");
    }
    public static void Install(string key,string path,string expected=null) {
        if (expected==null) using(var src=Resource(key)) expected=Digest(src);
        if (File.Exists(path)) using(var existing=File.OpenRead(path)) if (Digest(existing)==expected) return;
        string temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
            using(var src=Resource(key)) using(var dest=new FileStream(temp,FileMode.CreateNew,FileAccess.Write)) src.CopyTo(dest);
            using(var created=File.OpenRead(temp)) if (Digest(created)!=expected) throw new IOException("Повреждён файл "+key);
            if(File.Exists(path)) File.Replace(temp,path,null); else File.Move(temp,path);
        } finally {if(File.Exists(temp)) File.Delete(temp);}
    }
    public static void ShowError(string message) {
#if QA
        File.AppendAllText(Path.Combine(Root,"test.log"),"Warning: "+message+"\r\n");
#else
        MessageBox.Show(message,Title,MessageBoxButtons.OK,MessageBoxIcon.Warning);
#endif
    }
    [STAThread] public static void Main() {
        try {SetProcessDpiAwarenessContext(new IntPtr(-4));} catch(EntryPointNotFoundException){}
        bool first;
        using(var mutex=new Mutex(true,@"Local\LampaDesktop-6517D621"+
#if QA
        "QA"
#else
        "Main"
#endif
        ,out first)) {
            if(!first) {PostMessage(new IntPtr(0xffff),Activate,IntPtr.Zero,IntPtr.Zero); return;}
            try {
                AppDomain.CurrentDomain.AssemblyResolve+=Resolve;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                foreach(var folder in new[]{Bin,Plugins,Path.Combine(Root,"Licenses")})Directory.CreateDirectory(folder);
                Install("WebView2Loader.dll", Path.Combine(Bin,"WebView2Loader.dll"));
                foreach(var key in new[]{"Go.LICENSE.txt","Lampa.LICENSE.txt","WebView2.LICENSE.txt","WebView2.NOTICE.txt","SOURCES.txt"})
                    Install(key, Path.Combine(Root,"Licenses",key));
                Run();
            } catch(Exception e) { ShowError(e.GetBaseException().Message); }
        }
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void Run(){
        Microsoft.Web.WebView2.Core.CoreWebView2Environment.SetLoaderDllFolderPath(App.Bin);
        var server=new LocalServer();
        var layout=new WindowLayout();
        try{
#if !QA || CHECKSTART
            using(var prompt=new ServerWindow(server,layout,true)){
                if(prompt.ShowDialog()!=DialogResult.OK)return;
            }
#endif
            using(var form=new PlayerWindow(server,layout))Application.Run(form);
        }finally{server.Closing=true;server.Stop();}
    }
}

// Pass the actual desktop bounds across the two independent WebViews, including
// changes made by the user on the launch screen. Never persist window geometry.
internal sealed class WindowLayout {
    Rectangle bounds;
    bool maximized,borderless;
    public void Capture(Form source){
        maximized=source.WindowState==FormWindowState.Maximized;
        borderless=source.FormBorderStyle==FormBorderStyle.None;
        bounds=source.WindowState==FormWindowState.Normal?source.Bounds:source.RestoreBounds;
    }
    public void Apply(Form target){
        var area=(bounds.IsEmpty?Screen.PrimaryScreen:Screen.FromRectangle(bounds)).WorkingArea;
        target.MinimumSize=new Size(Math.Min(720,area.Width),Math.Min(460,area.Height));
        if(bounds.IsEmpty){
            target.StartPosition=FormStartPosition.CenterScreen;
            target.Size=new Size(Math.Min(1390,area.Width),Math.Min(880,area.Height));
            return;
        }
        target.StartPosition=FormStartPosition.Manual;
        if(borderless)target.FormBorderStyle=FormBorderStyle.None;
        target.Bounds=bounds;
        if(maximized)target.WindowState=FormWindowState.Maximized;
    }
}
