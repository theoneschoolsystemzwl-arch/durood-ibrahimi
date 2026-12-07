#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:?Android SDK required}}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/generated" "$TMP/classes" "$TMP/dex" dist
"$BT/aapt2" compile --dir res -o "$TMP/res.zip"
"$BT/aapt2" link -I "$PLATFORM" --manifest AndroidManifest.xml --custom-package app.duroodibrahimi.widget --java "$TMP/generated" -o "$TMP/resources.apk" "$TMP/res.zip"
find src "$TMP/generated" -name '*.java' > "$TMP/sources"
javac -encoding UTF-8 -source 8 -target 8 -classpath "$PLATFORM" -d "$TMP/classes" @"$TMP/sources"
jar cf "$TMP/classes.jar" -C "$TMP/classes" .
"$BT/d8" --lib "$PLATFORM" --min-api 24 --output "$TMP/dex" "$TMP/classes.jar"
cp "$TMP/resources.apk" "$TMP/unsigned.apk"
(cd "$TMP/dex"; zip -q "$TMP/unsigned.apk" classes*.dex)
"$BT/zipalign" -f 4 "$TMP/unsigned.apk" "$TMP/aligned.apk"
KEY="${WIDGET_KEYSTORE:-$TMP/debug.jks}"
if [[ ! -f "$KEY" ]]; then
 keytool -genkeypair -keystore "$KEY" -storepass android -keypass android -alias androiddebugkey -dname "CN=Durood Widget Test" -keyalg RSA -keysize 2048 -validity 10000
fi
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias "${WIDGET_KEY_ALIAS:-androiddebugkey}" --ks-pass "pass:${WIDGET_KEY_PASSWORD:-android}" --key-pass "pass:${WIDGET_KEY_PASSWORD:-android}" --out dist/Durood-Sharif-Widget.apk "$TMP/aligned.apk"
"$BT/apksigner" verify --verbose dist/Durood-Sharif-Widget.apk
