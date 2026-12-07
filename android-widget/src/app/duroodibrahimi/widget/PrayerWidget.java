package app.duroodibrahimi.widget;
import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.graphics.*;
import android.os.*;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;
import org.json.JSONArray;
import java.util.Locale;
public final class PrayerWidget extends AppWidgetProvider {
 static final String TICK="app.duroodibrahimi.widget.TICK",STOP="app.duroodibrahimi.widget.STOP_ADHAN";
 static final int FLAGS=PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE;
 static int[] ids(Context c){return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c,PrayerWidget.class));}
 static PendingIntent open(Context c){return PendingIntent.getActivity(c,10,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP),FLAGS);}
 static PendingIntent stop(Context c){return PendingIntent.getBroadcast(c,11,new Intent(c,PrayerWidget.class).setAction(STOP),FLAGS);}
 static PendingIntent alarmIntent(Context c,long at){return PendingIntent.getBroadcast(c,12,new Intent(c,PrayerWidget.class).setAction(TICK).putExtra("at",at),FLAGS);}
 static void refresh(Context context){
  Context c=context.getApplicationContext();JSONObject d=WidgetState.get(c);long now=System.currentTimeMillis();int[] widgets=ids(c);
  for(int id:widgets)render(c,id,d,now);
  schedule(c,d,now,widgets.length>0);
 }
 static void render(Context c,int id,JSONObject d,long now){
  RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.prayer_widget);
  v.setOnClickPendingIntent(R.id.widget_root,open(c));v.setOnClickPendingIntent(R.id.widget_alarm,stop(c));
  String today=WidgetState.day(d,now);
  JSONObject dates=d==null?null:d.optJSONObject("dates");String hijri=dates==null?"":dates.optString(today,"");
  if(hijri.isEmpty()||"—".equals(hijri))hijri=WidgetState.localHijri(now);
  v.setTextViewText(R.id.widget_hijri,hijri.replace(" (تخمینی)"," ≈").replace(" (est.)"," ≈"));
  v.setTextViewText(R.id.widget_name,d==null?"درود شریف گلوبل — لاگ اِن کریں":d.optString("name","رکن"));
  v.setImageViewResource(R.id.widget_photo,R.drawable.widget_person);
  if(d!=null){Bitmap photo=portrait(d.optString("photo"));if(photo!=null)v.setImageViewBitmap(R.id.widget_photo,photo);}
  boolean fresh=d!=null&&today.equals(d.optString("day"))&&System.currentTimeMillis()-WidgetState.prefs(c).getLong("synced",0)<24L*3600000;
  JSONArray rows=d==null?null:d.optJSONArray("tasks");
  v.removeAllViews(R.id.widget_slides);
  if(rows!=null&&rows.length()>0){
   for(int i=0;i<Math.min(rows.length(),100);i++){
    JSONObject row=rows.optJSONObject(i);if(row==null)continue;
    String title=row.optString("title","وظیفہ");
    String due= fresh?"آج کا بقایا "+fmt(row.optLong("today"))+"  |  ٹوٹل بقایا "+fmt(row.optLong("total")):"آخری محفوظ ریکارڈ · "+d.optString("day");
    if(!fresh)due+=" | بقایا "+fmt(row.optLong("total"));
    addSlide(c,v,title,due);
   }
  }else addSlide(c,v,d==null?"لاگ اِن کے لیے یہاں دبائیں":fresh&&rows!=null?"تمام وظائف مکمل":"وظائف اپڈیٹ کرنے کے لیے ایپ کھولیں",d==null?"":fresh&&rows!=null?"آج کا بقایا 0  |  ٹوٹل بقایا 0":"");
  JSONObject next=WidgetState.next(d,now);
  if(next==null){
   v.setViewVisibility(R.id.widget_countdown,View.GONE);
   v.setTextViewText(R.id.widget_prayer,d!=null&&d.optBoolean("confirmed")?"نماز کے اوقات ریفریش کرنے کے لیے ایپ کھولیں":d==null?"نماز کے اوقات · لاگ اِن کریں":"خودکار مقام کے لیے ایپ کھولیں");
  }else{
   v.setTextViewText(R.id.widget_prayer,next.optString("label")+" میں باقی");
   v.setViewVisibility(R.id.widget_countdown,View.VISIBLE);
   v.setChronometerCountDown(R.id.widget_countdown,true);
   v.setChronometer(R.id.widget_countdown,SystemClock.elapsedRealtime()+Math.max(0,next.optLong("at")-now),null,true);
  }
  String playing=WidgetState.prefs(c).getString("playingLabel","");
  boolean active=d!=null&&!playing.isEmpty()&&now-WidgetState.prefs(c).getLong("playingAt",0)<600000L;
  v.setViewVisibility(R.id.widget_alarm,active?View.VISIBLE:View.GONE);
  if(active){
   v.setViewVisibility(R.id.widget_countdown,View.GONE);
   v.setTextViewText(R.id.widget_prayer,"السلام علیکم "+d.optString("name")+"، "+playing+" کا وقت ہو گیا ہے");
   v.setInt(R.id.widget_prayer,"setMaxLines",2);
  }
  AppWidgetManager.getInstance(c).updateAppWidget(id,v);
 }
 static String fmt(long n){return String.format(Locale.US,"%,d",Math.max(0,n));}
 static void addSlide(Context c,RemoteViews parent,String title,String due){
  RemoteViews row=new RemoteViews(c.getPackageName(),R.layout.widget_slide);
  row.setTextViewText(R.id.slide_title,title);row.setTextViewText(R.id.slide_due,due);
  row.setOnClickPendingIntent(R.id.slide_root,open(c));parent.addView(R.id.widget_slides,row);
 }
 static Bitmap portrait(String value){
  try{
   if(value==null||!value.startsWith("data:image/")||value.length()>240000)return null;
   int comma=value.indexOf(',');if(comma<0)return null;
   byte[] bytes=android.util.Base64.decode(value.substring(comma+1),android.util.Base64.DEFAULT);
   BitmapFactory.Options check=new BitmapFactory.Options();check.inJustDecodeBounds=true;
   BitmapFactory.decodeByteArray(bytes,0,bytes.length,check);if(check.outWidth<=0||check.outHeight<=0)return null;
   BitmapFactory.Options opts=new BitmapFactory.Options();opts.inSampleSize=Math.max(1,Math.max(check.outWidth,check.outHeight)/128);
   Bitmap b=BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
   if(b==null)return null;Bitmap result=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888);
   Canvas canvas=new Canvas(result);Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
   BitmapShader shader=new BitmapShader(b,Shader.TileMode.CLAMP,Shader.TileMode.CLAMP);
   float scale=Math.max(96f/b.getWidth(),96f/b.getHeight());Matrix m=new Matrix();m.setScale(scale,scale);m.postTranslate((96-b.getWidth()*scale)/2,(96-b.getHeight()*scale)/2);shader.setLocalMatrix(m);paint.setShader(shader);canvas.drawCircle(48,48,48,paint);return result;
  }catch(Exception e){return null;}
 }
 static void schedule(Context c,JSONObject d,long now,boolean present){
  AlarmManager m=c.getSystemService(AlarmManager.class);if(m==null)return;
  PendingIntent pi=PendingIntent.getBroadcast(c,12,new Intent(c,PrayerWidget.class).setAction(TICK),PendingIntent.FLAG_NO_CREATE|PendingIntent.FLAG_IMMUTABLE);
  if(d==null||(!present&&!WidgetState.alarm(c,d))){if(pi!=null){m.cancel(pi);pi.cancel();}WidgetState.prefs(c).edit().remove("scheduledAt").apply();return;}
  JSONObject next=WidgetState.next(d,now);
  long midnight=WidgetState.midnight(d,now),at=next==null?midnight:Math.min(midnight,next.optLong("at"));
  if(at<=now)return;
  if(pi!=null&&WidgetState.prefs(c).getLong("scheduledAt",0)==at)return;
  if(pi!=null)m.cancel(pi);
  pi=alarmIntent(c,at);WidgetState.prefs(c).edit().putLong("scheduledAt",at).apply();
  try{
   if(Build.VERSION.SDK_INT<31||m.canScheduleExactAlarms())m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,pi);
   else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,pi);
  }catch(SecurityException e){m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,pi);}
 }
 @Override public void onUpdate(Context c,AppWidgetManager manager,int[] ids){refresh(c);}
 @Override public void onDeleted(Context c,int[] ids){super.onDeleted(c,ids);refresh(c);}
 @Override public void onDisabled(Context c){if(!WidgetState.alarm(c,WidgetState.get(c)))c.stopService(new Intent(c,AdhanService.class));refresh(c);}
 @Override public void onReceive(Context c,Intent intent){
  super.onReceive(c,intent);String action=intent.getAction();
  if(STOP.equals(action)){
   if(!WidgetState.prefs(c).getString("playingLabel","").isEmpty())c.stopService(new Intent(c,AdhanService.class));
   refresh(c);
  }else if(TICK.equals(action)){
   WidgetState.prefs(c).edit().remove("scheduledAt").apply();
   long at=intent.getLongExtra("at",0),now=System.currentTimeMillis();JSONObject d=WidgetState.get(c);
   JSONObject event=WidgetState.at(d,at);
   if(WidgetState.alarm(c,d)&&event!=null&&event.optBoolean("alert")&&now>=at&&now-at<10*60000L&&WidgetState.prefs(c).getLong("lastAdhan",0)!=at){
    WidgetState.prefs(c).edit().putLong("lastAdhan",at).apply();
    if(!MainActivity.foreground)AdhanService.alert(c,d,event);
   }
   refresh(c);
  }else if(Intent.ACTION_BOOT_COMPLETED.equals(action)||Intent.ACTION_TIME_CHANGED.equals(action)||Intent.ACTION_TIMEZONE_CHANGED.equals(action)||"android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(action)){WidgetState.prefs(c).edit().remove("scheduledAt").apply();refresh(c);}
 }
}
