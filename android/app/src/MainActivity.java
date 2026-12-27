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
    private WebView browser;
    private ValueCallback<Uri[]> picker;
    private boolean tv;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        tv = getPackageName().endsWith(".tv");
        browser = new WebView(this);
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
        browser.setWebViewClient(new WebViewClient(){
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
        browser.evaluateJavascript("document.querySelectorAll('video,audio').forEach(v=>v.pause())",null);
        browser.onPause();super.onPause();
    }
    @Override protected void onResume(){super.onResume();browser.onResume();}
    @Override protected void onDestroy(){
        if(picker!=null)picker.onReceiveValue(null);
        ((ViewGroup)browser.getParent()).removeView(browser);
        browser.destroy();browser=null;super.onDestroy();
    }
}
