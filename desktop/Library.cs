using System;
using System.IO;
using System.Diagnostics;
using System.Text;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Threading.Tasks;

internal sealed partial class PlayerWindow {
    Process library;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=8388608};
    void LibraryError(string text){
        if(!closing)web?.PostWebMessageAsJson(json.Serialize(new {library="error",data=text}));
    }
    static string PlayerPathFile=>Path.Combine(App.Root,"vlc-path.txt");
    static bool IsLocalVlc(string exe){
        if(string.IsNullOrWhiteSpace(exe)||!System.Text.RegularExpressions.Regex.IsMatch(exe,@"^[a-zA-Z]:\\")||
           !string.Equals(Path.GetFileName(exe),"vlc.exe",StringComparison.OrdinalIgnoreCase)||!File.Exists(exe))return false;
        var info=FileVersionInfo.GetVersionInfo(exe);
        return (info.ProductName??"").IndexOf("VLC",StringComparison.OrdinalIgnoreCase)>=0 ||
               (info.CompanyName??"").IndexOf("VideoLAN",StringComparison.OrdinalIgnoreCase)>=0;
    }
    void ChoosePlayer(){
        using(var dlg=new OpenFileDialog{Title="Выберите VLC media player",Filter="VLC media player (vlc.exe)|vlc.exe",
            FileName="vlc.exe",RestoreDirectory=true,CheckFileExists=true,Multiselect=false}){
            var old=VlcPath();
            if(old!=null)dlg.InitialDirectory=Path.GetDirectoryName(old);
            if(dlg.ShowDialog(this)!=DialogResult.OK)return;
            if(!IsLocalVlc(dlg.FileName)){
                web.PostWebMessageAsJson("{\"library\":\"vlcInvalid\"}");return;
            }
            File.WriteAllText(PlayerPathFile,dlg.FileName,new UTF8Encoding(false));
            web.PostWebMessageAsJson("{\"library\":\"vlcChosen\"}");
        }
    }
    static string VlcPath()=>FindVlc(PlayerPathFile);
    static string FindVlc(string preference){
        try{
            if(File.Exists(preference)){
                var file=File.ReadAllText(preference).Trim();
                if(IsLocalVlc(file))return file;
            }
        }catch(IOException){}catch(UnauthorizedAccessException){}catch(ArgumentException){}

        foreach(var baseDir in new[]{Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolder.ProgramFilesX86}){
            var dir=Environment.GetFolderPath(baseDir);
            if(!Path.IsPathRooted(dir))continue;
            string exe=Path.Combine(dir,"VideoLAN","VLC","vlc.exe");
            if(File.Exists(exe))return exe;
        }
        return null;
    }
    // Only called for a user-initiated VLC request. The browser can resolve the
    // numeric file index later, but cannot change the selected hash or origin.
    async Task WaitForStream(string hash,Guid ticket){
        string session=server.Endpoint;
        try{
            for(int n=0;n<210&&!closing&&server.Enabled;n++){
                string value=await web.ExecuteScriptAsync("window.iskraStreamIndex?.('"+ticket.ToString("D")+"')");
                if(closing||session!=server.Endpoint||!int.TryParse(value,out int index)||index<0)return;
                if(index>0){
                    LaunchVlc(server.Endpoint+"/stream?link="+hash+"&index="+index+"&play");
                    return;
                }
                await Task.Delay(350);
            }
            if(!closing)LibraryError("Не удалось дождаться списка файлов для VLC.");
        }catch(Exception err){if(!closing)LibraryError(err.Message);}
    }
    void LaunchVlc(string target){
        var exe=VlcPath();
        if(exe==null){web.PostWebMessageAsJson("{\"library\":\"vlcMissing\"}");return;}
        if(string.IsNullOrEmpty(target)||target.IndexOfAny(new[]{'"','\r','\n'})>=0)return;
        Process.Start(new ProcessStartInfo(exe,"--no-video-title-show -- \""+target+"\""){UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(exe)});
        web.PostWebMessageAsJson("{\"library\":\"launched\"}");
    }
    void EnableLibraryServer(){
        if(server.Enabled)WriteLibrary(json.Serialize(new{Cmd="torOn",Endpoint=server.Endpoint}));
    }
    void LibraryStart(){
        if(library!=null&&!library.HasExited)return;
        var exe=Path.Combine(App.Bin,"LampaRoom.exe");
        App.Install("LampaRoom.exe",exe);
        string arg="-library";
#if QA
        arg+=" -test-port";
#endif
        library=Process.Start(new ProcessStartInfo(exe,arg){
            UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,
            StandardOutputEncoding=Encoding.UTF8,WorkingDirectory=App.Root
        });
        library.OutputDataReceived+=(s,e)=>{
            if(closing||string.IsNullOrEmpty(e.Data)||IsDisposed)return;
            try{BeginInvoke((Action)(()=>{
                if(closing)return;
                try{
                    if(e.Data.EndsWith("\"library\":\"vlc\"}",StringComparison.Ordinal)){
                        var path=json.Deserialize<Dictionary<string,object>>(e.Data)["data"] as string;
                        if(!string.IsNullOrEmpty(path)&&Path.IsPathRooted(path)&&File.Exists(path))LaunchVlc(path);
                        return;
                    }
                    if(e.Data.StartsWith("{\"data\":[",StringComparison.Ordinal)){
                        var message=json.Deserialize<Dictionary<string,object>>(e.Data);
                        if(message["library"] as string=="roomAppend"){room?.Append(json.Serialize(message["data"]));return;}
                        if(message["library"] as string=="room"){OpenSavedRoom(json.Serialize(message["data"]));return;}
                    }
                    web.PostWebMessageAsJson(e.Data);
                }catch(Exception ex){LibraryError(ex.Message);}
            }));}catch(InvalidOperationException){}
        };
        library.BeginOutputReadLine();
#if QA && !CHECKSTART
        WriteLibrary("{\"Cmd\":\"torOn\"}");
#else
        EnableLibraryServer();
#endif
    }
    void LibrarySend(string value){
        LibraryStart();
        WriteLibrary(value);
    }
    void WriteLibrary(string value){
        var bytes=Encoding.UTF8.GetBytes(value+"\n");
        library.StandardInput.BaseStream.Write(bytes,0,bytes.Length);
        library.StandardInput.BaseStream.Flush();
    }
    bool ChooseFolder(){
        try{
            using(var picker=new FolderBrowserDialog{Description="Папка для новых загрузок Lampa",ShowNewFolderButton=true}){
                if(picker.ShowDialog(this)==DialogResult.OK){
                    LibrarySend(json.Serialize(new{Cmd="folder",Path=picker.SelectedPath}));
                    web.PostWebMessageAsJson(json.Serialize(new {library="chosen",data=picker.SelectedPath}));return true;
                }else web.PostWebMessageAsJson("{\"library\":\"cancelled\"}");
            }
        }catch(Exception ex){LibraryError(ex.Message);}
        return false;
    }
    void LibraryMessage(string payload,bool fromGesture=false){
        try{
            var raw=json.Deserialize<string>(payload).Substring(4);
            var data=json.Deserialize<Dictionary<string,object>>(raw);
            if(!data.TryGetValue("Cmd",out object val))return;
            string cmd=val as string;
#if !QA || CHECKSTART
            if(!server.Enabled&&(cmd=="vlcStream"||cmd=="measure"||cmd=="add"||cmd=="switchSource"||cmd=="episodes"||cmd=="resume"||cmd=="first")){
                LibraryError("Сначала подключите Server в настройках или через F10.");return;
            }
#endif
            if(cmd=="smart"&&!fromGesture)return;
            if(cmd=="measure"){if(fromGesture)LibrarySend("{\"Cmd\":\"measure\"}");return;}
            if(cmd=="chooseVlc"){if(fromGesture)ChoosePlayer();return;}
            if(cmd=="status"||cmd=="probeVlc"){
                web.PostWebMessageAsJson(json.Serialize(new {library="vlcState",data=VlcPath()!=null}));
                if(cmd=="probeVlc")return;
            }
            if(cmd=="vlc"||cmd=="vlcStream"){
                if(!fromGesture)return;
                if(VlcPath()==null){web.PostWebMessageAsJson("{\"library\":\"vlcMissing\"}");return;}
                if(cmd=="vlcStream"){
                    string hash=data["Hash"] as string;
                    if(!System.Text.RegularExpressions.Regex.IsMatch(hash??"",@"\A[a-fA-F0-9]{40}\z")||!int.TryParse(data["Index"]?.ToString(),out int index)||index<0)return;
                    if(index==0){
                        if(data.TryGetValue("Wait",out var idValue)&&Guid.TryParseExact(idValue as string,"D",out var ticket))
                            _=WaitForStream(hash,ticket);
                        return;
                    }
                    LaunchVlc(server.Endpoint+"/stream?link="+hash+"&index="+index+"&play");
                }else LibrarySend(json.Serialize(new{Cmd="vlc",ID=data["ID"] as string}));
                return;
            }
            if(cmd=="folder"){ChooseFolder();return;}
            if(cmd=="remove"&&MessageBox.Show(this,"Удалить выбранное задание и его видеофайл с диска? Это действие нельзя отменить.",App.Title,MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            if(cmd=="add"||cmd=="episodes"||cmd=="switchSource"){
                var rows=data["Rows"] as System.Collections.IList;
                if(rows==null||rows.Count==0)return;
                #if QA
                if(!raw.Contains("Local fixture"))return;
#else
                if(!fromGesture){LibraryError("Для загрузки выберите источник в приложении.");return;}
                if(data.TryGetValue("Choose",out var choose)&&true.Equals(choose)&&!ChooseFolder())return;
#endif
            }
            switch(cmd){
                case "smart": case "clubInfo": case "clubStop": case "status": case "episodes":case "switchSource":case "add":case "remove":case "pause":case "resume":case "first":case "room":case "play":
                    data.TryGetValue("ID",out object id);
                    data.TryGetValue("Group",out object group);
                    data.TryGetValue("Rows",out object entries);
                    LibrarySend(json.Serialize(new{Cmd=cmd,ID=id as string,Group=group as string,Rows=entries}));break;
            }
        }catch(Exception e){LibraryError(e.GetBaseException().Message);}
    }
    void LibraryStop(){
        try{if(library!=null){library.StandardInput.Close();if(!library.WaitForExit(1400))library.Kill();library.Dispose();}}catch{}
    }
}
