package app.iskra;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.net.Uri;
import android.content.Intent;
import java.io.*;
import java.util.*;

public final class MainActivity extends Activity {
    private static final String HOME = "http://localhost:8181/";
    // Worker requests do not pass through the Activity's WebViewClient. Serve
    // only the bundled range worker, without retaining an Activity or a WebView.
    private static final class MediaWorker extends ServiceWorkerClient {
        private final android.content.res.AssetManager assets;
        MediaWorker(android.content.res.AssetManager assets){ this.assets=assets; }
        @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request){
            String url=request.getUrl().toString();
            if(!url.startsWith(HOME))return null;
            if(url.equals(HOME+"paired-worker.js") && request.getMethod().equals("GET")){
                try{return new WebResourceResponse("application/javascript","UTF-8",assets.open("app/paired-worker.js"));}
                catch(IOException ignored){}
            }
            return new WebResourceResponse("text/plain","UTF-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
        }
    }
    private WebView browser;
    private ValueCallback<Uri[]> picker;
    private boolean tv;
    private UpdateDownload updates;
    private volatile DeviceServer server;
    private void stopHome(){
        DeviceServer old=server;
        server=null;
        if(old!=null)new Thread(old::stop).start();
    }
    private String exchange(String data) throws Exception{
        DeviceServer owner=server;
        if(owner==null)throw new IOException();
        java.util.concurrent.CountDownLatch ready=new java.util.concurrent.CountDownLatch(1);
        String[] reply={null};
        runOnUiThread(()->{
            if(browser==null||server!=owner)return;
            String script="JSON.stringify(window.iskraHandle("+org.json.JSONObject.quote(data)+"))";
            browser.evaluateJavascript(script,raw->{
                try{reply[0]=(String)new org.json.JSONTokener(raw).nextValue();}
                catch(Exception ignored){}
                ready.countDown();
            });
        });
        if(!ready.await(5,java.util.concurrent.TimeUnit.SECONDS)||reply[0]==null||server!=owner)throw new IOException();
        return reply[0];
    }
    private void startHome(JsPromptResult result){
        new Thread(()->{
            try{
                android.net.ConnectivityManager cm=(android.net.ConnectivityManager)getSystemService(CONNECTIVITY_SERVICE);
                android.net.Network network=cm.getActiveNetwork();
                android.net.NetworkCapabilities caps=cm.getNetworkCapabilities(network);
                if(caps==null||!(caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI)
                    ||caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_ETHERNET)))throw new IOException();
                for(android.net.LinkAddress local:cm.getLinkProperties(network).getLinkAddresses()){
                    java.net.InetAddress ip=local.getAddress();
                    if(!(ip instanceof java.net.Inet4Address)||!ip.isSiteLocalAddress())continue;
                    String address=ip.getHostAddress();
                    DeviceServer host=new DeviceServer(address,name->getAssets().open("app/"+name),this::exchange);
                    host.start(5000,true);
                    runOnUiThread(()->{
                        if(browser==null||isFinishing()||server!=null){new Thread(host::stop).start();result.cancel();return;}
                        server=host;
                        result.confirm("http://"+address+":"+DeviceServer.PORT);
                    });
                    return;
                }
            }catch(Exception ignored){}
            runOnUiThread(()->result.confirm(""));
        }).start();
    }



    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        tv = getPackageName().endsWith(".tv");
        browser = new WebView(this);
        updates=new UpdateDownload(this,browser);
        setContentView(browser);
        browser.setBackgroundColor(0xff121113);
        WebSettings cfg=browser.getSettings();
        cfg.setJavaScriptEnabled(true);
        cfg.setDomStorageEnabled(true);
        cfg.setAllowContentAccess(false);
        cfg.setAllowFileAccess(false);
        cfg.setMediaPlaybackRequiresUserGesture(false);
        cfg.setSupportMultipleWindows(false);
        cfg.setTextZoom(100);
        if(tv) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN,WindowManager.LayoutParams.FLAG_FULLSCREEN);
            browser.setVerticalScrollBarEnabled(false);
            browser.setHorizontalScrollBarEnabled(false);
        } else {
            getWindow().getDecorView().setOnApplyWindowInsetsListener((v,insets)->{
                v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
                return insets.consumeSystemWindowInsets();
            });
        }
        if(!tv){
            ServiceWorkerController.getInstance().setServiceWorkerClient(new MediaWorker(getApplicationContext().getAssets()));
        }
        browser.setWebViewClient(new WebViewClient(){
            @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){stopHome();}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
                String url=req.getUrl().toString();
                if(!url.startsWith(HOME))return null;
                String name=req.getUrl().getPath().substring(1);
                if(name.isEmpty())name="index.html";
                if(!name.contains("..")&&!name.contains("\\")&&!name.startsWith("/")&&req.getMethod().equals("GET")){
                    try{
                        String ext=MimeTypeMap.getFileExtensionFromUrl(name);
                        String mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                        if(name.endsWith(".js"))mime="application/javascript";
                        if(name.endsWith(".css"))mime="text/css";
                        if(name.endsWith(".svg"))mime="image/svg+xml";
                        if(name.endsWith(".wasm"))mime="application/wasm";
                        if(name.endsWith(".woff2"))mime="font/woff2";
                        return new WebResourceResponse(mime==null?"application/octet-stream":mime,"UTF-8",getAssets().open("app/"+name));
                    }catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
                if(!req.isForMainFrame())return false;
                Uri target=req.getUrl();
                if(target.toString().startsWith(HOME+"app-update/")){
                    if(browser.getUrl()!=null && browser.getUrl().startsWith(HOME)){
                        String value=target.toString().substring((HOME+"app-update/").length());
                        if(req.hasGesture())updates.request(value);
                        else new AlertDialog.Builder(MainActivity.this).setTitle("Обновить ISKRA?")
                            .setNegativeButton("Отмена",null).setPositiveButton("Продолжить",(d,w)->updates.request(value)).show();
                    }
                    return true;
                }
                if(target.toString().startsWith(HOME))return false;
                if(req.hasGesture()&&"https".equals(target.getScheme())&&target.getHost()!=null){
                    new AlertDialog.Builder(MainActivity.this).setTitle("Открыть в браузере?")
                    .setMessage(target.getHost()).setNegativeButton("Отмена",null)
                    .setPositiveButton("Открыть",(d,w)->{try{startActivity(new Intent(Intent.ACTION_VIEW,target));}catch(Exception ignored){}}).show();
                }
                return true;
            }
        });
        browser.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onJsPrompt(WebView view,String url,String message,String value,JsPromptResult result){
                if(!tv||!url.startsWith(HOME)||!message.startsWith("ISKRA:"))return false;
                if(message.equals("ISKRA:stop")){stopHome();result.confirm("");return true;}
                if(!message.equals("ISKRA:start")||server!=null){result.cancel();return true;}
                new AlertDialog.Builder(MainActivity.this).setTitle("Подключить устройства?")
                    .setMessage("В домашней сети откроется веб-версия ISKRA. Доступ к профилю нужно подтвердить на телевизоре.")
                    .setOnCancelListener(d->result.cancel()).setNegativeButton("Отмена",(d,w)->result.cancel())
                    .setPositiveButton("Включить",(d,w)->startHome(result)).show();
                return true;
            }
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams request){
                if(picker!=null)picker.onReceiveValue(null);
                picker=cb;
                try { startActivityForResult(request.createIntent(),5); }
                catch(Exception e){picker=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        browser.requestFocus();
        browser.loadUrl(HOME);
    }
    @Override protected void onActivityResult(int req,int result,Intent data){
        super.onActivityResult(req,result,data);
        if(req==5&&picker!=null){
            Uri[] selected=WebChromeClient.FileChooserParams.parseResult(result,data);
            if(selected!=null)for(Uri u:selected)if(!"content".equals(u.getScheme())||getPackageName().equals(u.getAuthority())){selected=null;break;}
            picker.onReceiveValue(selected);picker=null;
        }
    }
    @Override public boolean dispatchKeyEvent(KeyEvent event){
        int code=event.getKeyCode();
        if(code==KeyEvent.KEYCODE_BACK){
            if(event.getAction()==KeyEvent.ACTION_UP)onBackPressed();
            return true;
        }
        String key=null;
        switch(code){
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:key="toggle";break;
            case KeyEvent.KEYCODE_MEDIA_PLAY:key="resume";break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE:key="pause";break;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:key="forward";break;
            case KeyEvent.KEYCODE_MEDIA_REWIND:key="reverse";break;
            case KeyEvent.KEYCODE_MENU:key="menu";break;
        }
        if(tv&&key!=null&&browser!=null){
            if(event.getAction()==KeyEvent.ACTION_DOWN&&event.getRepeatCount()==0)
                browser.evaluateJavascript("window.iskraRemote?.('"+key+"')",null);
            return true;
        }
        return super.dispatchKeyEvent(event);
    }
    @Override public void onBackPressed(){
        browser.evaluateJavascript("Boolean(window.iskraBack?.())",result->{
            if(!"true".equals(result)&&!isFinishing())new AlertDialog.Builder(this)
                .setTitle("Выйти из ISKRA?").setNegativeButton("Остаться",null)
                .setPositiveButton("Выйти",(d,w)->finish()).show();
        });
    }
    @Override protected void onPause(){
        updates.pause();
        browser.evaluateJavascript("document.querySelectorAll('video,audio').forEach(v=>v.pause())",null);
        browser.onPause();super.onPause();
    }
    @Override protected void onResume(){super.onResume();browser.onResume();updates.resume();}
    @Override protected void onDestroy(){
        stopHome();
        if(picker!=null)picker.onReceiveValue(null);
        ((ViewGroup)browser.getParent()).removeView(browser);
        browser.destroy();browser=null;super.onDestroy();
    }
}
