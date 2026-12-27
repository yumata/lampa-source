package app.iskra;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.WebView;
import android.widget.Toast;
import java.io.File;
import java.io.FileInputStream;
import java.security.MessageDigest;
import java.util.Arrays;

// The renderer supplies a release number and digest, never a URL, intent or file path.
final class UpdateDownload {
    private static final String MIME="application/vnd.android.package-archive";
    private final Activity activity;
    private final WebView web;
    private final DownloadManager manager;
    private final SharedPreferences prefs;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final Runnable poll=this::check;
    private boolean visible,checking;
    private long ready=-1;
    private String previous="";

    UpdateDownload(Activity owner,WebView browser){
        activity=owner;
        web=browser;
        manager=(DownloadManager)owner.getSystemService(Context.DOWNLOAD_SERVICE);
        prefs=owner.getSharedPreferences("app-update",Context.MODE_PRIVATE);
    }
    private long id(){return prefs.getLong("download",-1);}
    private String version(){return prefs.getString("version","");}
    private String filename(String v){
        return "ISKRA-"+(activity.getPackageName().endsWith(".tv")?"TV":"Phone")+"-"+v+".apk";
    }
    private void status(String state){
        if(!visible||state.equals(previous))return;
        previous=state;
        web.evaluateJavascript("window.iskraPendingUpdate='"+state+"';window.iskraUpdateStatus?.(window.iskraPendingUpdate)",null);
    }
    private void toast(String text){Toast.makeText(activity,text,Toast.LENGTH_LONG).show();}
    private void clear(){
        long current=id();
        if(current>=0)try{manager.remove(current);}catch(Exception ignored){}
        prefs.edit().clear().apply();
        ready=-1;
        handler.removeCallbacks(poll);
    }
    void request(String value){
        if(!visible||!value.matches("[0-9]{1,5}\\.[0-9]{1,5}\\.[0-9]{1,5}/[a-f0-9]{64}"))return;
        String[] parts=value.split("/");
        String v=parts[0];
        try{
            if(id()>=0&&v.equals(version())&&parts[1].equals(prefs.getString("digest",""))){
                if(ready==id())install();
                else {previous="";check();}
                return;
            }
            clear();
            String name=filename(v);
            Uri url=Uri.parse("https://github.com/CyberRat-blip/ISKRA/releases/download/v"+v+"/"+name);
            DownloadManager.Request req=new DownloadManager.Request(url)
                .setTitle("ISKRA "+v).setMimeType(MIME)
                .setDestinationInExternalFilesDir(activity,"updates",name)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE);
            long job=manager.enqueue(req);
            prefs.edit().putLong("download",job).putString("version",v).putString("digest",parts[1]).apply();
            status("downloading");
            toast("Скачиваем ISKRA "+v);
            check();
        }catch(Exception e){clear();status("failed");}
    }
    void pause(){visible=false;ready=-1;handler.removeCallbacks(poll);}
    void resume(){
        visible=true;
        previous="";
        if(id()>=0)handler.postDelayed(poll,1500);
    }
    private void check(){
        handler.removeCallbacks(poll);
        final long job=id();
        if(job<0||!visible||checking)return;
        if(ready==job){status("ready");return;}
        final String v=version(),digest=prefs.getString("digest","");
        checking=true;
        new Thread(()->{
            int result=DownloadManager.STATUS_FAILED;
            try(Cursor cursor=manager.query(new DownloadManager.Query().setFilterById(job))){
                if(cursor!=null&&cursor.moveToFirst()){
                    int state=cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    if(state==DownloadManager.STATUS_SUCCESSFUL){
                        PackageInfo installed=activity.getPackageManager().getPackageInfo(activity.getPackageName(),PackageManager.GET_SIGNATURES);
                        if(installed.versionName.equals(v))result=-1;
                        else if(verified(v,digest,installed))result=state;
                    }else result=state;
                }
            }catch(Exception ignored){}
            final int state=result;
            handler.post(()->{
                checking=false;
                if(!visible)return;
                if(job!=id()){check();return;}
                if(state==-1){clear();return;}
                if(state==DownloadManager.STATUS_FAILED){clear();status("failed");return;}
                if(state==DownloadManager.STATUS_SUCCESSFUL){
                    ready=job;status("ready");
                    toast("ISKRA "+v+" загружена. Нажмите стрелку ещё раз для установки.");
                    return;
                }
                status("downloading");
                handler.postDelayed(poll,2000);
            });
        },"iskra-update").start();
    }
    private boolean verified(String v,String digest,PackageInfo installed)throws Exception{
        File file=new File(activity.getExternalFilesDir("updates"),filename(v));
        if(!file.isFile()||file.length()>128L*1024*1024)return false;
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        try(FileInputStream input=new FileInputStream(file)){
            byte[] buf=new byte[65536];
            for(int n;(n=input.read(buf))!=-1;)sha.update(buf,0,n);
        }
        StringBuilder hex=new StringBuilder();
        for(byte b:sha.digest())hex.append(Integer.toHexString(256+(b&255)).substring(1));
        if(!digest.equals(hex.toString()))return false;
        PackageInfo apk=activity.getPackageManager().getPackageArchiveInfo(file.getPath(),PackageManager.GET_SIGNATURES);
        return apk!=null && installed.packageName.equals(apk.packageName) && v.equals(apk.versionName)
            && apk.versionCode>installed.versionCode && installed.signatures!=null && installed.signatures.length>0
            && Arrays.equals(installed.signatures,apk.signatures);
    }
    private void install(){
        try{
            if(!activity.getPackageManager().canRequestPackageInstalls()){
                toast("Разрешите установку из ISKRA и снова нажмите стрелку.");
                activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:"+activity.getPackageName())));
                return;
            }
            Uri apk=manager.getUriForDownloadedFile(ready);
            if(apk==null){clear();status("failed");return;}
            activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(apk,MIME)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        }catch(Exception e){toast("Не удалось открыть установщик Android.");}
    }
}
