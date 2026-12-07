const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const root='android-widget/src/app/duroodibrahimi/widget/';
const main=fs.readFileSync(root+'MainActivity.java','utf8');
const detector=fs.readFileSync(root+'LegacyDuroodApps.java','utf8');
const manifest=fs.readFileSync('android-widget/AndroidManifest.xml','utf8');
const pwa=fs.readFileSync('public/pwa.js','utf8');
const ci=fs.readFileSync('.github/workflows/android-widget-apk.yml','utf8');
test('first native resume requests migration without login, sync or widget state',()=>{
 const resume=main.split('void onResume(){')[1].split('void onDestroy(){')[0];
 const migration=main.split('void offerLegacyRemoval(boolean manual){')[1].split('void finishFirstWidgetSetup(){')[0];
 assert.match(resume,/root\.post\(\(\)->offerLegacyRemoval\(\)\)/);
 assert.match(migration,/Intent\.ACTION_DELETE/);
 assert.doesNotMatch(migration,/setNegativeButton|setPositiveButton|if\([^\n]*WidgetState\.get\(this\)==null/);
 assert.match(main,/setupOfferedThisLaunch\|\|legacyRemovalPending/);
});
test('replacement targets only recognized Durood packages and excludes itself',()=>{
 assert.match(detector,/authorizedWebApk\(pm,info\)&&!c\.getPackageName\(\)\.equals/);
 assert.match(detector,/CATEGORY_LAUNCHER/);
 assert.match(detector,/exactOrigin\(start\)/);
 assert.match(manifest,/REQUEST_DELETE_PACKAGES/);
});
test('release and install entry points agree',()=>{
 assert.match(manifest,/android:versionCode="5"/);
 assert.match(main,/homeWidgetVersion\(\)\{return 5;/);
 assert.match(pwa,/const APK_VERSION=5;/);
 assert.match(pwa,/releases\/download\/widget-v5\//);
 assert.match(ci,/gh release create widget-v5/);
});
