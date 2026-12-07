package app.duroodibrahimi.widget;

import android.app.Activity;
import android.os.Bundle;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.graphics.Color;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceError;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebSettings;
import android.webkit.WebChromeClient;
import android.widget.TextView;
import android.widget.FrameLayout;
import android.view.ViewGroup;
import android.view.View;
import android.view.Gravity;

public final class MainActivity extends Activity {
    static volatile boolean foreground=false;
    private PrayerLocation prayerLocation;
    private final java.util.Set<String> legacyOffered=new java.util.HashSet<>();
    private boolean legacyDialogShowing=false,legacyRemovalPending=false;
    private String pendingLegacyPackage=null;
    // Use the published and verified HTTPS website; Firebase Auth/Firestore still run online.
    private static final String WEB_URL = "https://durood-e-ibrahimi-global-c74e0.web.app/";
    private static final String WEB_HOST = "durood-e-ibrahimi-global-c74e0.web.app";
    private static final int PICK_IMAGE = 42;
    private android.webkit.ValueCallback<Uri[]> pendingImage;
    private boolean pendingPdfPicker=false;
    private WebView web;
    private FrameLayout root;
    private TextView retryView;
    private boolean pageFailed=false;
    private boolean nativeImmersive=false;
    private volatile boolean mainPageTrusted=false;

    private void showRetry() {
        pageFailed=true;
        if(retryView!=null)retryView.setVisibility(View.VISIBLE);
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prayerLocation=new PrayerLocation(this);
        getWindow().setStatusBarColor(Color.rgb(9,72,56));
        getWindow().setNavigationBarColor(Color.BLACK);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsetsIgnoringVisibility(
                        android.view.WindowInsets.Type.systemBars()
                        | android.view.WindowInsets.Type.displayCutout());
                int keyboard = insets.getInsets(android.view.WindowInsets.Type.ime()).bottom;
                if(nativeImmersive)root.setPadding(0,0,0,keyboard);
                else root.setPadding(bars.left,bars.top,bars.right,Math.max(bars.bottom,keyboard));
                return android.view.WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        root.post(root::requestApplyInsets);
        try {
            web = new WebView(this);
            web.addJavascriptInterface(new ReaderControls(),"DuroodAndroid");
            WebSettings settings = web.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            // Honor the HTML mobile viewport and never auto-zoom a wide
            // intermediate document to fit the screen during dashboard load.
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(false);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(true);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            settings.setSupportMultipleWindows(false);
            web.setWebChromeClient(new WebChromeClient() {
                @Override public boolean onShowFileChooser(WebView view,
                        android.webkit.ValueCallback<Uri[]> callback, FileChooserParams params) {
                    if (pendingImage != null) pendingImage.onReceiveValue(null);
                    pendingImage = callback;
                    Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    pick.addCategory(Intent.CATEGORY_OPENABLE);
                    pendingPdfPicker=false;
                    for(String type:params.getAcceptTypes())if(type!=null&&(type.contains("application/pdf")||type.contains(".pdf")))pendingPdfPicker=true;
                    pick.setType(pendingPdfPicker?"application/pdf":"image/*");
                    try { startActivityForResult(pick, PICK_IMAGE); }
                    catch (ActivityNotFoundException e) { finishImage(null); }
                    return true;
                }
            });
            web.setWebViewClient(new WebViewClient() {
                @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                    Uri uri=Uri.parse(url==null?"":url);
                    mainPageTrusted="https".equals(uri.getScheme())&&WEB_HOST.equals(uri.getHost());
                    pageFailed=false;
                    if(retryView!=null)retryView.setVisibility(View.GONE);
                }
                @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if(request.isForMainFrame())showRetry();
                }
                @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                    if(request.isForMainFrame() && response.getStatusCode()>=400)showRetry();
                }
                @Override public void onPageFinished(WebView view, String url) {
                    if(!pageFailed && retryView!=null)retryView.setVisibility(View.GONE);
                }
                @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (!request.isForMainFrame()) return false;
                    Uri target = request.getUrl();
                    if (WEB_HOST.equals(target.getHost()) && "https".equals(target.getScheme())) {
                        return false;
                    }
                    String scheme = target.getScheme();
                    if (!"https".equals(scheme) && !"tel".equals(scheme) && !"mailto".equals(scheme)) {
                        return true;
                    }
                    if (request.hasGesture()) {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, target));
                        } catch (ActivityNotFoundException ignored) { }
                    }
                    return true;
                }
            });
            root.addView(web,new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
            retryView=new TextView(this);
            retryView.setText("Page could not load. Check your internet.\\nTap here to retry.");
            retryView.setTextSize(17);
            retryView.setTextColor(Color.rgb(9,72,56));
            retryView.setBackgroundColor(Color.WHITE);
            retryView.setGravity(Gravity.CENTER);
            retryView.setPadding(24,40,24,40);
            retryView.setOnClickListener(v -> {
                retryView.setVisibility(View.GONE);
                if(web!=null)web.loadUrl(WEB_URL);
            });
            root.addView(retryView,new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
            retryView.setVisibility(View.GONE);
            web.loadUrl(WEB_URL);
        } catch (Exception error) {
            // A missing / broken Android System WebView should not close the app immediately.
            TextView message = new TextView(this);
            message.setText("Unable to start the web app. Check Android System WebView and your internet connection.");
            message.setTextSize(17);
            message.setPadding(32,50,32,24);
            root.addView(message,new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT));
        }
    }
    private void finishImage(Uri selected) {
        android.webkit.ValueCallback<Uri[]> callback = pendingImage;
        pendingImage = null;
        if (callback != null) callback.onReceiveValue(selected == null ? null : new Uri[]{selected});
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if(request==104){legacyRemovalPending=false;String removed=pendingLegacyPackage;pendingLegacyPackage=null;if(result==RESULT_OK||removed!=null&&!LegacyDuroodApps.find(this).contains(removed))root.postDelayed(()->offerLegacyRemoval(),350);return;}
        if(request==102){if(pendingFirstPin){pendingFirstPin=false;root.post(this::pinWidgetNow);}return;}
        if (request != PICK_IMAGE) return;
        Uri selected = result == RESULT_OK && data != null ? data.getData() : null;
        if (selected != null && "content".equals(selected.getScheme())) {
            try {
                String mime = getContentResolver().getType(selected);
                if (mime != null && (pendingPdfPicker?mime.equals("application/pdf"):mime.startsWith("image/"))) { finishImage(selected); return; }
            } catch (SecurityException ignored) { }
        }
        finishImage(null);
    }
    private boolean pendingFirstPin=false;
    private void pinWidgetNow(){
        android.appwidget.AppWidgetManager manager=android.appwidget.AppWidgetManager.getInstance(this);
        if(PrayerWidget.ids(this).length>0)return;
        if(Build.VERSION.SDK_INT>=26&&manager.isRequestPinAppWidgetSupported()){
            try{manager.requestPinAppWidget(new android.content.ComponentName(this,PrayerWidget.class),null,null);return;}catch(RuntimeException ignored){}
        }
        android.widget.Toast.makeText(this,"Long press the home screen → Widgets → Durood Widget",android.widget.Toast.LENGTH_LONG).show();
    }
    private boolean setupOfferedThisLaunch=false;
    private void defaultWidgetSetup(){
        if(!foreground||setupOfferedThisLaunch)return;
        setupOfferedThisLaunch=true;
        boolean widgetMissing=PrayerWidget.ids(this).length==0;
        boolean offered=getPreferences(MODE_PRIVATE).getBoolean("widgetSetupOfferedV3",false);
        if(offered&&!widgetMissing){prayerLocation.refresh(false);return;}
        getPreferences(MODE_PRIVATE).edit().putBoolean("widgetSetupOfferedV3",true).apply();
        pendingFirstPin=true;
        new android.app.AlertDialog.Builder(this).setTitle("درود شریف — خودکار سیٹ اپ")
            .setMessage("نماز کے خودکار اوقات، اسلامی تاریخ، اذان اور لائیو ویجٹ کے لیے فون کی اجازتیں مکمل کریں۔")
            .setCancelable(false)
            .setPositiveButton("سیٹ اپ شروع کریں",(d,w)->{
                pendingFirstPin=true;
                if(!prayerLocation.allowed()){requestPermissions(new String[]{PrayerLocation.PERMISSION},103);}
                else{prayerLocation.refresh(true);continueWidgetSetup();}
            }).show();
    }
    private void continueWidgetSetup(){
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=android.content.pm.PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},101);return;}
        finishFirstWidgetSetup();
    }
    private void offerLegacyRemoval(){offerLegacyRemoval(false);}
    private void offerLegacyRemoval(boolean manual){
        if(!foreground||legacyDialogShowing||legacyRemovalPending||WidgetState.get(this)==null)return;
        if(manual)legacyOffered.clear();
        java.util.List<String> old=LegacyDuroodApps.find(this);
        String chosen=null;
        for(String pkg:old)if(!legacyOffered.contains(pkg)){chosen=pkg;break;}
        if(chosen==null){
            if(manual)android.widget.Toast.makeText(this,"اگر سبز Google والا آئیکن موجود ہے تو اسے دیر تک دبائیں اور Remove / Uninstall کریں۔",android.widget.Toast.LENGTH_LONG).show();
            return;
        }
        final String pkg=chosen;final boolean webApk=LegacyDuroodApps.webPackage(pkg);
        legacyOffered.add(pkg);legacyDialogShowing=true;
        new android.app.AlertDialog.Builder(this).setTitle(webApk?"پرانی Google درود شریف ایپ مل گئی":"پرانی درود شریف ایپ مل گئی")
            .setMessage("نئی ایپ تیار ہے۔ پہلے پرانی ایپ کے آف لائن وظائف sync کر لیں۔ صرف پرانی درود شریف ایپ ہٹائی جائے گی؛ نئی ایپ برقرار رہے گی۔")
            .setPositiveButton("پرانی ایپ Uninstall کریں",(dialog,which)->{
                try{
                    legacyRemovalPending=true;pendingLegacyPackage=pkg;
                    Intent remove=new Intent(Intent.ACTION_DELETE,Uri.parse("package:"+pkg));
                    remove.putExtra(Intent.EXTRA_RETURN_RESULT,true);
                    startActivityForResult(remove,104);
                }catch(RuntimeException ex){
                    legacyRemovalPending=false;pendingLegacyPackage=null;
                    android.widget.Toast.makeText(this,"Android Settings سے پرانی ایپ ہٹائیں۔",android.widget.Toast.LENGTH_LONG).show();
                }
            }).setNegativeButton("ابھی ریکارڈ sync کرنا ہے",null)
            .setOnDismissListener(dialog->legacyDialogShowing=false).show();
    }
    private void finishFirstWidgetSetup(){
        if(!pendingFirstPin)return;
        if(Build.VERSION.SDK_INT>=31){
            android.app.AlarmManager am=getSystemService(android.app.AlarmManager.class);
            if(am!=null&&!am.canScheduleExactAlarms())try{startActivityForResult(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName())),102);return;}catch(RuntimeException ignored){}
        }
        pendingFirstPin=false;pinWidgetNow();
    }
    private void requestExactWidgetAlarm(){
        if(Build.VERSION.SDK_INT>=31){
            android.app.AlarmManager manager=getSystemService(android.app.AlarmManager.class);
            if(manager!=null&&!manager.canScheduleExactAlarms()){
                try{startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName())));}catch(Exception ignored){}
            }
        }
    }
    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results){
        super.onRequestPermissionsResult(requestCode,permissions,results);
        if(requestCode==101){if(pendingFirstPin)finishFirstWidgetSetup();else requestExactWidgetAlarm();}
        if(requestCode==103){if(prayerLocation.allowed())prayerLocation.refresh(true);if(pendingFirstPin)continueWidgetSetup();}
    }
    private boolean trustedPage() {
        // JavaScriptInterface runs off the UI thread; do not call WebView.getUrl().
        return mainPageTrusted;
    }
    private void updateImmersive(boolean enabled) {
        nativeImmersive=enabled;
        final int flags=enabled?
            View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_LAYOUT_STABLE:0;
        if(Build.VERSION.SDK_INT>=30){
            android.view.WindowInsetsController controller=getWindow().getInsetsController();
            if(controller!=null){
                if(enabled){
                    controller.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    controller.hide(android.view.WindowInsets.Type.statusBars()|android.view.WindowInsets.Type.navigationBars());
                }else{
                    controller.show(android.view.WindowInsets.Type.statusBars()|android.view.WindowInsets.Type.navigationBars());
                }
            }
        }else{
            getWindow().getDecorView().setSystemUiVisibility(flags);
        }
        if(root!=null)root.requestApplyInsets();
    }
    private final class ReaderControls {
        @JavascriptInterface public int homeWidgetVersion(){return 4;}
        @JavascriptInterface public String automaticPrayerLocation(){if(!trustedPage()||prayerLocation==null)return "";runOnUiThread(()->prayerLocation.refresh(false));return prayerLocation.snapshot();}
        @JavascriptInterface public void requestAutomaticPrayerLocation(){if(!trustedPage())return;runOnUiThread(()->{if(prayerLocation.allowed())prayerLocation.refresh(true);else requestPermissions(new String[]{PrayerLocation.PERMISSION},103);});}
        @JavascriptInterface public void removeLegacyApp(){if(!trustedPage())return;runOnUiThread(()->offerLegacyRemoval(true));}
        @JavascriptInterface public boolean pushHomeWidget(String payload){
            if(!trustedPage())return false;
            try{WidgetState.save(MainActivity.this,payload);runOnUiThread(()->{PrayerWidget.refresh(MainActivity.this);defaultWidgetSetup();if(!pendingFirstPin)offerLegacyRemoval();});return true;}
            catch(Exception e){return false;}
        }
        @JavascriptInterface public void clearHomeWidget(){
            if(!trustedPage())return;
            runOnUiThread(()->{WidgetState.clear(MainActivity.this);stopService(new Intent(MainActivity.this,AdhanService.class));PrayerWidget.refresh(MainActivity.this);});
        }
        @JavascriptInterface public void pinHomeWidget(){
            if(!trustedPage())return;
            runOnUiThread(()->{
                android.appwidget.AppWidgetManager manager=android.appwidget.AppWidgetManager.getInstance(MainActivity.this);
                if(Build.VERSION.SDK_INT>=26&&manager.isRequestPinAppWidgetSupported()){
                    if(PrayerWidget.ids(MainActivity.this).length==0)
                      manager.requestPinAppWidget(new android.content.ComponentName(MainActivity.this,PrayerWidget.class),null,null);
                    else android.widget.Toast.makeText(MainActivity.this,"Widget already placed",android.widget.Toast.LENGTH_SHORT).show();
                }else android.widget.Toast.makeText(MainActivity.this,"Long press the home screen → Widgets → Durood Widget",android.widget.Toast.LENGTH_LONG).show();
            });
        }
        @JavascriptInterface public void homeWidgetPermissions(){
            if(!trustedPage())return;
            runOnUiThread(()->{
                if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=android.content.pm.PackageManager.PERMISSION_GRANTED){
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},101);return;
                }
                requestExactWidgetAlarm();
            });
        }

        // Independent motor engine: a non-repeating high-amplitude envelope on every tap.
        // Android 16 frequency control; reflection retains compatibility with SDK 35 builds.
    private android.os.VibrationEffect frequencyPulse(android.os.Vibrator motor,int level){
      if(Build.VERSION.SDK_INT<36)return null;
      final float requestedFrequency=1000f;
      try{
        Class<?> vibrator=android.os.Vibrator.class;
        if(!Boolean.TRUE.equals(vibrator.getMethod("areEnvelopeEffectsSupported").invoke(motor)))return null;
        Object profile=vibrator.getMethod("getFrequencyProfile").invoke(motor);
        Object info=vibrator.getMethod("getEnvelopeEffectInfo").invoke(motor);
        if(profile==null||info==null)return null;
        float min=((Number)profile.getClass().getMethod("getMinFrequencyHz").invoke(profile)).floatValue();
        float max=((Number)profile.getClass().getMethod("getMaxFrequencyHz").invoke(profile)).floatValue();
        if(!Float.isFinite(min)||!Float.isFinite(max)||min<=0||max<min)return null;
        // Prefer the fastest frequency that still produces a strong physical response.
        float peakGs=((Number)profile.getClass().getMethod("getMaxOutputAccelerationGs").invoke(profile)).floatValue();
        Object strongRange=profile.getClass().getMethod("getFrequencyRange",float.class).invoke(profile,peakGs*0.75f);
        float low=min,high=max;
        if(strongRange instanceof android.util.Range){
          android.util.Range<?> range=(android.util.Range<?>)strongRange;
          low=Math.max(min,((Number)range.getLower()).floatValue());
          high=Math.min(max,((Number)range.getUpper()).floatValue());
        }
        if(high<low)return null;
        final float frequency=Math.max(low,Math.min(high,requestedFrequency));
        long minTime=((Number)info.getClass().getMethod("getMinControlPointDurationMillis").invoke(info)).longValue();
        long maxTime=((Number)info.getClass().getMethod("getMaxControlPointDurationMillis").invoke(info)).longValue();
        long maxTotal=((Number)info.getClass().getMethod("getMaxDurationMillis").invoke(info)).longValue();
        long edge=Math.max(8L,minTime),hold=Math.max(150L,minTime);
        if(minTime<=0||edge>maxTime||hold>maxTime||2*edge+hold>maxTotal)return null;
        Class<?> builderType=Class.forName("android.os.VibrationEffect$WaveformEnvelopeBuilder");
        Object builder=builderType.getConstructor().newInstance();
        builderType.getMethod("setInitialFrequencyHz",float.class).invoke(builder,frequency);
        java.lang.reflect.Method point=builderType.getMethod("addControlPoint",float.class,float.class,long.class);
        float strength=level/10f;
        point.invoke(builder,strength,frequency,edge);
        point.invoke(builder,strength,frequency,hold);
        point.invoke(builder,0f,frequency,edge);
        android.os.VibrationEffect built=(android.os.VibrationEffect)builderType.getMethod("build").invoke(builder);
        motorReport="requested-hz:"+Math.round(frequency);
        return built;
      }catch(Exception | LinkageError unavailable){return null;}
    }
    private volatile String motorReport="ready";
    private android.os.Vibrator getTapMotor(){
      if(Build.VERSION.SDK_INT>=31){
        android.os.VibratorManager manager=getSystemService(android.os.VibratorManager.class);
        return manager==null?null:manager.getDefaultVibrator();
      }
      return getSystemService(android.os.Vibrator.class);
    }
    private String motorAvailability(){
      if(!trustedPage())return "untrusted";
      if(checkSelfPermission(android.Manifest.permission.VIBRATE)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return "permission";
      android.os.Vibrator motor=getTapMotor();
      if(motor==null||!motor.hasVibrator())return "no-motor";
      if(android.provider.Settings.System.getInt(getContentResolver(),android.provider.Settings.System.HAPTIC_FEEDBACK_ENABLED,1)==0)return "system-off";
      return "ready";
    }
    @JavascriptInterface public String tapMotorDiagnostic(){
      try{
        String availability=motorAvailability();
        return "v6|"+(availability.equals("ready")?motorReport:availability);
      }catch(RuntimeException ex){return "v6|error";}
    }
    private void sendTapEffect(android.os.Vibrator motor,android.os.VibrationEffect effect){
      if(Build.VERSION.SDK_INT>=33){
        motor.vibrate(effect,new android.os.VibrationAttributes.Builder().setUsage(android.os.VibrationAttributes.USAGE_TOUCH).build());
      }else{
        motor.vibrate(effect,new android.media.AudioAttributes.Builder()
          .setUsage(android.media.AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
          .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
      }
    }
    @JavascriptInterface public boolean pulseTasbihMotor(int strength) {
      if(strength<=0)return false;
      final int level=Math.min(10,strength);
      try {
        motorReport=motorAvailability();
        if(!"ready".equals(motorReport))return false;
        android.os.Vibrator motor=getTapMotor();
        if(motor==null)return false;
        final long length=60L+level*12L;
        if(Build.VERSION.SDK_INT>=26){
          android.os.VibrationEffect effect=frequencyPulse(motor,level);
          if(effect!=null){
            try{sendTapEffect(motor,effect);return true;}
            catch(RuntimeException unsupported){android.util.Log.w("TasbihMotor","Frequency effect rejected; using full amplitude",unsupported);}
          }
          int amplitude=motor.hasAmplitudeControl()?Math.max(1,level*255/10):android.os.VibrationEffect.DEFAULT_AMPLITUDE;
          // A single uninterrupted full-amplitude pulse is easier to feel than a short envelope.
          final long[] timings={0,length};
          final int[] amplitudes={0,amplitude};
          sendTapEffect(motor,android.os.VibrationEffect.createWaveform(timings,amplitudes,-1));
          motorReport="requested-pulse:"+length+"ms";
        }else{
          motor.vibrate(length);
          motorReport="requested-pulse:"+length+"ms";
        }
        return true;
      }catch(RuntimeException error){
        motorReport="error:"+error.getClass().getSimpleName();
        android.util.Log.w("TasbihMotor","Motor request failed",error);
        return false;
      }
    }
    @JavascriptInterface public void setImmersive(boolean enabled) {
            if(!trustedPage())return;
            runOnUiThread(()->updateImmersive(enabled));
        }
    }
    @Override public void onBackPressed() {
        if(nativeImmersive){
            updateImmersive(false);
            web.evaluateJavascript("window.dispatchEvent(new Event('durood-exit-immersive'))",null);
            return;
        }
        if(web!=null && web.canGoBack())web.goBack();
        else super.onBackPressed();
    }
    @Override protected void onPause(){
        foreground=false;
        if(web!=null)web.onPause();
        super.onPause();
    }
    @Override protected void onResume(){
        foreground=true;
        if(prayerLocation!=null&&prayerLocation.allowed()&&WidgetState.get(this)!=null)prayerLocation.refresh(false);
        PrayerWidget.refresh(this);
        super.onResume();
        if(web!=null)web.onResume();
        if(root!=null&&setupOfferedThisLaunch&&!pendingFirstPin)root.postDelayed(()->offerLegacyRemoval(),350);
    }
    @Override protected void onDestroy(){
        finishImage(null);
        if(prayerLocation!=null)prayerLocation.finish();
        if(web!=null){
            root.removeView(web);
            web.destroy();
            web=null;
        }
        super.onDestroy();
    }
}
