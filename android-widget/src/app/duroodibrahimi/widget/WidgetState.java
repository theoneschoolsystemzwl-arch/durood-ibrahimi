package app.duroodibrahimi.widget;
import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;
import org.json.JSONArray;
import java.text.SimpleDateFormat;
import java.util.*;
final class WidgetState {
 static SharedPreferences prefs(Context c){return c.getSharedPreferences("private_widget_summary_v1",Context.MODE_PRIVATE);}
 static synchronized void save(Context c,String payload)throws Exception{
  if(payload==null||payload.length()>320000)throw new IllegalArgumentException();
  JSONObject data=new JSONObject(payload);
  String uid=data.optString("uid");
  if(uid.isEmpty()||uid.length()>150||data.optString("name").length()>100||data.optJSONArray("prayers")==null||data.optJSONArray("prayers").length()>80||(data.optJSONArray("tasks")!=null&&data.optJSONArray("tasks").length()>100))throw new IllegalArgumentException();
  SharedPreferences p=prefs(c);
  JSONObject previous=get(c);
  SharedPreferences.Editor editor=p.edit().putString("summary",data.toString()).putLong("synced",System.currentTimeMillis());
  if(previous==null||!uid.equals(previous.optString("uid")))editor.remove("muted").remove("lastAdhan").remove("playingLabel").remove("playingAt");
  editor.apply();
 }
 static synchronized JSONObject get(Context c){
  try{return new JSONObject(prefs(c).getString("summary",""));}catch(Exception e){return null;}
 }
 static synchronized void clear(Context c){prefs(c).edit().clear().apply();}
 static boolean alarm(Context c,JSONObject d){return d!=null&&d.optBoolean("confirmed")&&d.optBoolean("alarmEnabled");}
 static String localHijri(long time){
  try{
   android.icu.util.IslamicCalendar cal=new android.icu.util.IslamicCalendar();
   cal.setCalculationType(android.icu.util.IslamicCalendar.CalculationType.ISLAMIC_CIVIL);
   cal.setTimeInMillis(time);
   String[] months={"محرم","صفر","ربیع الاول","ربیع الثانی","جمادی الاول","جمادی الثانی","رجب","شعبان","رمضان","شوال","ذوالقعدہ","ذوالحجہ"};
   return cal.get(android.icu.util.Calendar.DAY_OF_MONTH)+" "+months[cal.get(android.icu.util.Calendar.MONTH)]+" "+cal.get(android.icu.util.Calendar.YEAR)+" ہجری (تخمینی)";
  }catch(RuntimeException ex){return "اسلامی تاریخ اپڈیٹ ہو رہی ہے";}
 }
 static String day(JSONObject d,long time){
  SimpleDateFormat format=new SimpleDateFormat("yyyy-MM-dd",Locale.US);
  format.setTimeZone(TimeZone.getTimeZone(d==null?TimeZone.getDefault().getID():d.optString("zone",TimeZone.getDefault().getID())));
  return format.format(new Date(time));
 }
 static long midnight(JSONObject d,long time){
  Calendar calendar=Calendar.getInstance(TimeZone.getTimeZone(d==null?TimeZone.getDefault().getID():d.optString("zone",TimeZone.getDefault().getID())));
  calendar.setTimeInMillis(time);calendar.add(Calendar.DATE,1);calendar.set(Calendar.HOUR_OF_DAY,0);calendar.set(Calendar.MINUTE,0);calendar.set(Calendar.SECOND,1);calendar.set(Calendar.MILLISECOND,0);
  return calendar.getTimeInMillis();
 }
 static JSONObject next(JSONObject d,long now){
  if(d==null)return null;JSONArray a=d.optJSONArray("prayers");if(a==null)return null;
  JSONObject best=null;
  for(int i=0;i<a.length();i++){JSONObject e=a.optJSONObject(i);if(e!=null&&e.optLong("at")>now&&(best==null||e.optLong("at")<best.optLong("at")))best=e;}
  return best;
 }
 static JSONObject at(JSONObject d,long time){
  if(d==null)return null;JSONArray a=d.optJSONArray("prayers");if(a==null)return null;
  for(int i=0;i<a.length();i++){JSONObject e=a.optJSONObject(i);if(e!=null&&e.optLong("at")==time)return e;}return null;
 }
}
