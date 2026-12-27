using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Text;
using System.Threading.Tasks;

// A dedicated instance has no access to the download/room command channel.
// Only the packaged web ZIP is copied into its pipe, never the Windows profile.
internal sealed partial class PlayerWindow {
    Process devicesProcess;

    static bool HomeAddress(IPAddress address){
        var b=address.GetAddressBytes();
        return b.Length==4 && (b[0]==10 || b[0]==172 && b[1]>=16 && b[1]<=31 || b[0]==192 && b[1]==168);
    }

    static Dictionary<string,string> DeviceNetworks(){
        var choices=new Dictionary<string,string>();
#if DEVICE_TEST
        choices.Add("127.0.0.1","Test");
#else
        var other=new Dictionary<string,string>();
        foreach(var adapter in NetworkInterface.GetAllNetworkInterfaces()){
            if(adapter.OperationalStatus!=OperationalStatus.Up)continue;
            var kind=adapter.NetworkInterfaceType;
            if(kind!=NetworkInterfaceType.Ethernet && kind!=NetworkInterfaceType.GigabitEthernet &&
               kind!=NetworkInterfaceType.Wireless80211 && kind!=NetworkInterfaceType.FastEthernetT)continue;
            try{
                var props=adapter.GetIPProperties();
                var group=props.GatewayAddresses.Count>0?choices:other;
                foreach(var ip in props.UnicastAddresses)
                    if(HomeAddress(ip.Address))group[ip.Address.ToString()]=adapter.Name;
            }catch(NetworkInformationException){}
        }
        if(choices.Count==0)return other;
#endif
        return choices;
    }

    void SendDevices(string state,object value=null){
        if(!closing && web!=null)web.PostWebMessageAsJson(json.Serialize(new {devices=state,value}));
    }
    void DeviceOptions(){
        try{SendDevices("networks",DeviceNetworks());}
        catch(NetworkInformationException){SendDevices("networks",new Dictionary<string,string>());}
    }
    void StopDevices(){
        var process=devicesProcess;
        devicesProcess=null;
        if(process==null)return;
        try{
            process.StandardInput.Close();
            if(!process.WaitForExit(400))process.Kill();
        }catch(InvalidOperationException){}catch(IOException){}catch(System.ComponentModel.Win32Exception){}
        finally{process.Dispose();}
    }

    static async Task SendWebBundle(Process host){
        var output=host.StandardInput.BaseStream;
        using(var stream=App.Resource("web.zip")){
            var bytes=BitConverter.GetBytes(checked((int)stream.Length));
            await output.WriteAsync(bytes,0,bytes.Length).ConfigureAwait(false);
            await stream.CopyToAsync(output).ConfigureAwait(false);
            await output.FlushAsync().ConfigureAwait(false);
        }
    }
    async Task StartDevices(string address){
        if(closing||devicesProcess!=null)return;
        Process host=null;
        try{
            if(!DeviceNetworks().ContainsKey(address)){
                SendDevices("unavailable");
                return;
            }
            var exe=Path.Combine(App.Bin,"LampaRoom.exe");
            App.Install("LampaRoom.exe",exe);
            var flags="-devices "+address;
#if DEVICE_TEST
            flags+=" -test-port";
#endif
            host=Process.Start(new ProcessStartInfo(exe,flags){
                UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,
                StandardOutputEncoding=Encoding.UTF8,WorkingDirectory=App.Bin
            });
            devicesProcess=host;
            await SendWebBundle(host);
            if(host!=devicesProcess||closing)return;
            var ready=host.StandardOutput.ReadLineAsync();
            if(await Task.WhenAny(ready,Task.Delay(6500))!=ready)throw new IOException();
            var result=await ready;
            if(host!=devicesProcess||closing)return;
            if(result=="bind-failed"){
                StopDevices();
                SendDevices("bindFailed");
                return;
            }
            if(result!="ready")throw new IOException();
            SendDevices("ready","http://"+address+":18765");
            while(host==devicesProcess&&!closing){
                var packet=await host.StandardOutput.ReadLineAsync();
                if(host!=devicesProcess||closing)return;
                if(packet==null || packet.Length>1500000)throw new IOException();
                if(packet=="page"){SendDevices("page");continue;}
                // Treat the validated envelope as data, never as script text.
                var answer=await web.ExecuteScriptAsync("window.iskraHandle?.("+json.Serialize(packet)+")");
                if(host!=devicesProcess||closing)return;
                if(string.IsNullOrEmpty(answer)||!answer.StartsWith("{",StringComparison.Ordinal)||
                   answer.Length>2000000||answer.IndexOfAny(new[]{'\n','\r'})!=-1)throw new IOException();
                var bytes=Encoding.UTF8.GetBytes(answer+"\n");
                var pipe=host.StandardInput.BaseStream;
                await pipe.WriteAsync(bytes,0,bytes.Length);
                await pipe.FlushAsync();
            }
        }catch(Exception){
            if(!closing && host==devicesProcess){
                StopDevices();
                SendDevices("failed");
            }
        }
    }
}
