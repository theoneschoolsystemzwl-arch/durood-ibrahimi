package app.duroodibrahimi.widget;

import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Bundle;
import java.util.*;

/** Only identifies known Durood APKs and Chrome WebAPKs for the verified Durood origin.
 * Never scans all installed packages or matches solely by an application label. */
final class LegacyDuroodApps {
 static final String[] ORIGINS={"durood-e-ibrahimi-global-c74e0.web.app","durood-e-ibrahimi-global-c74e0.firebaseapp.com"};
 static final String[] NATIVE={"app.duroodibrahimi.online","com.theoneschoolsystemzw.duroodlive","app.duroodibrahimi.widget"};
 static final String PREFIX="org.chromium.webapk.shell_apk.";
 static boolean exactOrigin(String value){
  if(value==null||value.isEmpty())return false;
  try{Uri u=Uri.parse(value);if(!"https".equalsIgnoreCase(u.getScheme())||(u.getPort()!=-1&&u.getPort()!=443)||u.getUserInfo()!=null)return false;
   for(String host:ORIGINS)if(host.equalsIgnoreCase(u.getHost()))return true;
  }catch(RuntimeException ignored){}
  return false;
 }
 static boolean webPackage(String name){return name!=null&&(name.startsWith("org.chromium.webapk.")||name.startsWith("com.android.webapp."));}
 static boolean authorizedWebApk(PackageManager pm,ResolveInfo info){
  if(info==null||info.activityInfo==null||!webPackage(info.activityInfo.packageName))return false;
  String name=info.activityInfo.packageName;
  try{
   ApplicationInfo app=pm.getApplicationInfo(name,PackageManager.GET_META_DATA);
   Bundle meta=app.metaData;
   if(meta!=null){
    String start=meta.getString(PREFIX+"startUrl"),scope=meta.getString(PREFIX+"scope"),manifest=meta.getString(PREFIX+"webManifestUrl");
    // If available, every metadata URL must stay on the known Durood site.
    if(start!=null||scope!=null||manifest!=null){
     if((start!=null&&!exactOrigin(start))||(scope!=null&&!exactOrigin(scope))||(manifest!=null&&!exactOrigin(manifest)))return false;
     return exactOrigin(start)||exactOrigin(scope)||exactOrigin(manifest);
    }
   }
   // Fallback when the WebAPK does not expose metadata: require its exported
   // web intent filter to declare our exact HTTPS host, never a wildcard.
   if(info.filter!=null&&info.filter.hasDataScheme("https")){
    boolean hostFound=false;
    for(int i=0;i<info.filter.countDataAuthorities();i++){
     String host=info.filter.getDataAuthority(i).getHost();
     boolean known=false;for(String h:ORIGINS)if(h.equalsIgnoreCase(host))known=true;
     if(!known)return false;hostFound=true;
    }
    return hostFound;
   }
  }catch(PackageManager.NameNotFoundException|RuntimeException ignored){}
  return false;
 }
 static List<String> find(Context c){
  PackageManager pm=c.getPackageManager();Set<String> found=new LinkedHashSet<>();
  // Prefer the old Google-installed copy, then the two historical native wrappers.
  for(String host:ORIGINS){
   Intent view=new Intent(Intent.ACTION_VIEW,Uri.parse("https://"+host+"/")).addCategory(Intent.CATEGORY_BROWSABLE);
   try{
    for(ResolveInfo info:pm.queryIntentActivities(view,PackageManager.GET_RESOLVED_FILTER)){
     if(authorizedWebApk(pm,info)&&!c.getPackageName().equals(info.activityInfo.packageName))found.add(info.activityInfo.packageName);
    }
   }catch(RuntimeException ignored){}
  }
  // Some WebAPKs expose their start URL in metadata but not a default HTTPS
  // handler. Query launcher entries only; still require the verified origin.
  try{
   Intent launcher=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
   for(ResolveInfo info:pm.queryIntentActivities(launcher,PackageManager.GET_RESOLVED_FILTER)){
    if(authorizedWebApk(pm,info)&&!c.getPackageName().equals(info.activityInfo.packageName))found.add(info.activityInfo.packageName);
   }
  }catch(RuntimeException ignored){}
  for(String p:NATIVE)try{pm.getPackageInfo(p,0);if(!c.getPackageName().equals(p))found.add(p);}catch(PackageManager.NameNotFoundException|RuntimeException ignored){}
  return new ArrayList<>(found);
 }
}
