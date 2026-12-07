package app.duroodibrahimi.widget;
import android.content.*;
import android.content.pm.PackageManager;
import android.location.*;
import android.os.*;
import org.json.JSONObject;
import java.util.*;

final class PrayerLocation {
 static final String PERMISSION="android.permission.ACCESS_COARSE_LOCATION";
 private final Context context;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private LocationListener listener;
 private LocationManager manager;
 private long attempted=0;
 private final Runnable timeout=()->finish();
 PrayerLocation(Context c){context=c.getApplicationContext();}
 boolean allowed(){return context.checkSelfPermission(PERMISSION)==PackageManager.PERMISSION_GRANTED;}
 private android.content.SharedPreferences prefs(){return context.getSharedPreferences("prayer_location_device_v1",Context.MODE_PRIVATE);}
 String snapshot(){
  if(!allowed())return "";
  android.content.SharedPreferences p=prefs();long at=p.getLong("at",0);
  if(at==0||!TimeZone.getDefault().getID().equals(p.getString("zone","")))return "";
  try{return new JSONObject().put("lat",Double.longBitsToDouble(p.getLong("lat",0))).put("lon",Double.longBitsToDouble(p.getLong("lon",0))).put("at",at).put("zone",TimeZone.getDefault().getID()).toString();}catch(Exception e){return "";}
 }
 void refresh(boolean force){
  if(!allowed()||listener!=null)return;
  long now=SystemClock.elapsedRealtime();
  if(!force&&attempted>0&&now-attempted<15*60000)return;
  attempted=now;
  manager=context.getSystemService(LocationManager.class);if(manager==null)return;
  List<String> providers;
  try{providers=manager.getProviders(true);}catch(RuntimeException ex){return;}
  Location best=null;
  for(String provider:providers){
   if("passive".equals(provider))continue;
   try{Location loc=manager.getLastKnownLocation(provider);if(loc!=null&&(best==null||loc.getTime()>best.getTime()))best=loc;}catch(RuntimeException ignored){}
  }
  if(best!=null&&System.currentTimeMillis()-best.getTime()<24*3600000L)save(best);
  listener=new LocationListener(){
   @Override public void onLocationChanged(Location location){save(location);finish();}
   @Override public void onStatusChanged(String provider,int status,Bundle extras){}
   @Override public void onProviderEnabled(String provider){}
   @Override public void onProviderDisabled(String provider){}
  };
  boolean requested=false;
  for(String provider:providers){
   if("passive".equals(provider))continue;
   try{manager.requestSingleUpdate(provider,listener,Looper.getMainLooper());requested=true;}catch(RuntimeException ignored){}
  }
  if(requested)handler.postDelayed(timeout,15000);else finish();
 }
 private void save(Location location){
  if(location==null||!allowed()||location.getTime()<=0||System.currentTimeMillis()-location.getTime()>24*3600000L)return;
  // Coarse, reduced precision coordinates are sufficient for calculating local prayer times.
  double lat=Math.round(location.getLatitude()*100.0)/100.0,lon=Math.round(location.getLongitude()*100.0)/100.0;
  if(!Double.isFinite(lat)||!Double.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return;
  android.content.SharedPreferences p=prefs();if(p.getLong("at",0)>location.getTime())return;
  p.edit().putLong("lat",Double.doubleToLongBits(lat)).putLong("lon",Double.doubleToLongBits(lon)).putLong("at",location.getTime()).putString("zone",TimeZone.getDefault().getID()).apply();
 }
 void finish(){handler.removeCallbacks(timeout);if(manager!=null&&listener!=null)try{manager.removeUpdates(listener);}catch(RuntimeException ignored){}listener=null;}
}
