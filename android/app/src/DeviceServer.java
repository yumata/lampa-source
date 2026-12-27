package app.iskra;

import fi.iki.elonen.NanoHTTPD;
import fi.iki.elonen.NanoHTTPD.Response.Status;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.Semaphore;

// No filesystem, proxy, upload, discovery, or playback endpoints.
final class DeviceServer extends NanoHTTPD {
    static final int PORT=18765;
    interface Files {InputStream open(String name) throws IOException;}
    interface Profile {String exchange(String request) throws Exception;}
    private final Files files;
    private final Profile profile;
    private final String authority;
    private final Semaphore slots=new Semaphore(2);
    DeviceServer(String address,Files files,Profile profile){
        super(address,PORT);
        this.files=files;
        this.profile=profile;
        this.authority=address+":"+PORT;
        setAsyncRunner(new DefaultAsyncRunner(){
            private final Set<ClientHandler> open=Collections.synchronizedSet(new HashSet<>());
            @Override public synchronized void exec(ClientHandler h){
                if(open.size()>=16){h.close();return;}
                open.add(h);
                super.exec(h);
            }
            @Override public void closed(ClientHandler h){open.remove(h);super.closed(h);}
        });
    }
    @Override public Response serve(IHTTPSession session){
        Map<String,String> h=session.getHeaders();
        String name=session.getUri(),origin=h.get("origin");
        if(!authority.equals(h.get("host")) || !name.startsWith("/") || name.contains("..") ||
           name.contains("\\") || name.contains("//") || name.contains("\0"))
            return reject(Status.FORBIDDEN);
        Response res;
        try{
            if("/sync".equals(name)){
                if(!("http://"+authority).equals(origin)&&!"http://localhost:8181".equals(origin))
                    return reject(Status.FORBIDDEN);
                if(session.getMethod()==Method.OPTIONS){
                    res=newFixedLengthResponse(Status.OK,MIME_PLAINTEXT,"");
                    res.addHeader("Access-Control-Allow-Methods","POST");
                    res.addHeader("Access-Control-Allow-Headers","content-type");
                    res.addHeader("Access-Control-Allow-Private-Network","true");
                }else{
                    int length=Integer.parseInt(h.get("content-length"));
                    if(session.getMethod()!=Method.POST||length<=0||length>1500000||h.containsKey("transfer-encoding"))
                        return reject(Status.BAD_REQUEST);
                    if(!slots.tryAcquire())return reject(Status.SERVICE_UNAVAILABLE);
                    try{
                        byte[] bytes=new byte[length];
                        new DataInputStream(session.getInputStream()).readFully(bytes);
                        String result=profile.exchange(new String(bytes,StandardCharsets.UTF_8));
                        res=newFixedLengthResponse(Status.OK,"application/json",result);
                    }finally{slots.release();}
                }
                res.addHeader("Access-Control-Allow-Origin",origin);
                res.addHeader("Vary","Origin");
                res.addHeader("Cache-Control","no-store");
            }else if(session.getMethod()==Method.GET){
                name=name.length()==1?"index.html":name.substring(1);
                if(name.equals("session.js"))res=newFixedLengthResponse(Status.OK,"application/javascript",
                    "window.iskraPlatform='web';window.iskraHome=location.origin;");
                else res=newChunkedResponse(Status.OK,mime(name),files.open(name));
                res.addHeader("Referrer-Policy","no-referrer");
                res.addHeader("X-Frame-Options","DENY");
                res.addHeader("Cache-Control","no-cache");
            }else return reject(Status.BAD_REQUEST);
            res.addHeader("X-Content-Type-Options","nosniff");
            res.closeConnection(true);
            return res;
        }catch(Exception failure){return reject(Status.NOT_FOUND);}
    }
    private Response reject(Status status){
        Response r=newFixedLengthResponse(status,MIME_PLAINTEXT,status.getDescription());
        r.closeConnection(true);
        return r;
    }
    private String mime(String name){
        String ext=name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);
        switch(ext){
            case "js":return "application/javascript";
            case "css":return "text/css";
            case "html":return "text/html; charset=utf-8";
            case "woff":case "woff2":case "ttf":return "font/"+ext;
            case "svg":return "image/svg+xml";
            case "jpg":return "image/jpeg";
            case "webp":case "png":case "gif":return "image/"+ext;
            case "json":return "application/json";
            case "mp3":return "audio/mpeg";
            case "wasm":return "application/wasm";
            default:return "application/octet-stream";
        }
    }
}
