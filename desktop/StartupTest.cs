// Built only with -TestStartup. Run via node devices/test-startup.cjs.
using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class PlayerWindow {
    IntPtr firstWindow;
    bool sawPrompt;
    string Mode => Environment.GetCommandLineArgs()[1];
    string Target => Environment.GetCommandLineArgs()[2];
    async void WatchStartup(){
        firstWindow=Handle;
        try{
            for(int n=0; n<300 && !closing && web==null; ++n){
                await Task.Delay(100);
                if(closing || web!=null)return;
                ServerWindow prompt=null;
                foreach(Control c in Controls)if(c is ServerWindow)prompt=(ServerWindow)c;
                if(prompt==null)continue;
                if(Mode=="auto")throw new Exception("Unexpected startup prompt. "+server.RestoreError+" canRestore="+server.CanRestore);
                if(prompt.TopLevel || prompt.Parent!=this || prompt.Bounds!=ClientRectangle)
                    throw new Exception("Prompt does not fill the main window");
                var surface=((WebView2)prompt.Controls[0]).CoreWebView2;
                if(surface==null || await surface.ExecuteScriptAsync("!!document.querySelector('#submit:enabled')")!="true")continue;
                sawPrompt=true;
                if(Mode=="failed" && await surface.ExecuteScriptAsync("!!document.querySelector('#warning:not([hidden])')")!="true")
                    throw new Exception("Restore error missing");
                if(Mode=="failed"||Mode=="skip")await surface.ExecuteScriptAsync("document.querySelector('#skip').click()");
                else await surface.ExecuteScriptAsync("document.querySelector('#address').value="+json.Serialize(Target)+";document.querySelector('#remember').checked="+(Mode=="once"?"false":"true")+";document.querySelector('#submit').click()");
                return;
            }
        }catch(Exception err){ File.WriteAllText(Path.Combine(App.Root,"error.txt"),err.ToString());Close(); }
    }
    async Task Test(){
        for(int n=0;n<180;n++){
            if(await web.ExecuteScriptAsync("typeof window.iskraEndpoint==='string'")=="true")break;
            await Task.Delay(100);
        }
        bool connected=Mode!="failed" && Mode!="skip";
        if(Handle!=firstWindow || TopMost || (Mode=="auto")==sawPrompt)throw new Exception("Wrong window handoff");
        if(await web.ExecuteScriptAsync("window.iskraEndpoint")!=json.Serialize(connected?Target:""))
            throw new Exception("Player received the wrong Server");
        if(connected && server.CanRestore!=(Mode!="once"))throw new Exception("Incorrect startup preference");
        File.WriteAllText(Path.Combine(App.Root,"verified"),Mode);
        Close();
    }
}
