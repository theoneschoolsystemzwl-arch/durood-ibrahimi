package app.duroodibrahimi.widget;
import android.app.*;
import android.content.*;
import android.media.*;
import android.os.*;
import org.json.JSONObject;
public final class AdhanService extends Service {
 static final int ID=421;
 static final String STOP="STOP",CHANNEL="prayer_adhan",VIBRATE="prayer_adhan_vibration";
 MediaPlayer player; Handler handler=new Handler(Looper.getMainLooper());
 static boolean allowed(Context c){return Build.VERSION.SDK_INT<33||c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")==android.content.pm.PackageManager.PERMISSION_GRANTED;}
 static Notification notification(Context c,String label,boolean vibration,boolean playing){
  String channel=vibration?VIBRATE:CHANNEL;
  NotificationManager nm=c.getSystemService(NotificationManager.class);
  if(Build.VERSION.SDK_INT>=26){
   NotificationChannel ch=new NotificationChannel(channel,"نماز اور اذان",NotificationManager.IMPORTANCE_HIGH);
   ch.setSound(null,null);ch.enableVibration(vibration);nm.createNotificationChannel(ch);
  }
  Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,channel):new Notification.Builder(c);
  JSONObject account=WidgetState.get(c);String name=account==null?"":account.optString("name");
  b.setSmallIcon(R.drawable.widget_person).setContentTitle("السلام علیکم "+name).setContentText(label+" کی نماز کا وقت ہو گیا ہے"+(playing?" — اذان جاری ہے":"")).setContentIntent(PrayerWidget.open(c)).setAutoCancel(!playing).setOngoing(playing).setCategory(Notification.CATEGORY_ALARM);
  if(vibration&&Build.VERSION.SDK_INT<26)b.setVibrate(new long[]{0,300,200,300});
  if(playing)b.addAction(android.R.drawable.ic_media_pause,"اذان بند کریں",PendingIntent.getService(c,43,new Intent(c,AdhanService.class).setAction(STOP),PrayerWidget.FLAGS));
  return b.build();
 }
 static void alert(Context c,JSONObject data,JSONObject event){
  if(!allowed(c))return;
  String label=event.optString("label","نماز");boolean vibration=data.optBoolean("vibrate");
  if(data.optBoolean("sound")){
   try{
    Intent i=new Intent(c,AdhanService.class).putExtra("label",label).putExtra("vibrate",vibration).putExtra("fajr",label.contains("فجر")||label.toLowerCase().contains("fajr"));
    if(Build.VERSION.SDK_INT>=26)c.startForegroundService(i);else c.startService(i);
    return;
   }catch(RuntimeException ignored){}
  }
  c.getSystemService(NotificationManager.class).notify(ID,notification(c,label,vibration,false));
 }
 @Override public IBinder onBind(Intent i){return null;}
 @Override public int onStartCommand(Intent i,int flags,int startId){
  if(i==null||STOP.equals(i.getAction())||!allowed(this)||!WidgetState.alarm(this,WidgetState.get(this))){stopSelf();return START_NOT_STICKY;}
  try{
   startForeground(ID,notification(this,i.getStringExtra("label"),i.getBooleanExtra("vibrate",false),true));
   WidgetState.prefs(this).edit().putString("playingLabel",i.getStringExtra("label")).putLong("playingAt",System.currentTimeMillis()).apply();
   PrayerWidget.refresh(this);
   releasePlayer();
   boolean fajr=i.getBooleanExtra("fajr",false);
   int res=getResources().getIdentifier(fajr?"adhan_fajr":"adhan_regular","raw",getPackageName());
   player=new MediaPlayer();
   player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
   if(res!=0){android.content.res.AssetFileDescriptor fd=getResources().openRawResourceFd(res);try{player.setDataSource(fd.getFileDescriptor(),fd.getStartOffset(),fd.getLength());}finally{fd.close();}}
   else{String base="https://cdn.jsdelivr.net/gh/nandxorandor/Athan@ad2bf1799add51cca4aaf1f123b1c212378c7786/app/src/main/assets/athan/";player.setDataSource(base+(fajr?"fajr/Developer_Athan-3_Fajr.mp3":"developer/Developer_Athan-1.mp3"));}
   player.setOnPreparedListener(p->p.start());player.setOnCompletionListener(p->stopSelf());player.setOnErrorListener((p,a,b)->{stopSelf();return true;});
   player.prepareAsync();handler.removeCallbacksAndMessages(null);handler.postDelayed(()->stopSelf(),600000);
  }catch(Exception ex){stopSelf();}
  return START_NOT_STICKY;
 }
 void releasePlayer(){if(player!=null){try{player.release();}catch(Exception ignored){}player=null;}}
 @Override public void onDestroy(){handler.removeCallbacksAndMessages(null);releasePlayer();WidgetState.prefs(this).edit().remove("playingLabel").remove("playingAt").apply();PrayerWidget.refresh(this);stopForeground(true);super.onDestroy();}
}