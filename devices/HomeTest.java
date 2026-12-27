package app.iskra;
import java.io.*;
public class HomeTest{
 public static void main(String[] args)throws Exception{
  BufferedReader in=new BufferedReader(new InputStreamReader(System.in,"UTF-8"));
  DeviceServer srv=new DeviceServer("127.0.0.1",name->new FileInputStream("build/iskra/"+name),body->{
    System.out.println(body);
    return in.readLine();
  });
  srv.start(5000,false);
  System.out.println("ready");
 }
}
