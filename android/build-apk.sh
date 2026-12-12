#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
sdk=${ANDROID_HOME:-"$HOME/runtime/android/sdk"}
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
: "${SAJO_KEYSTORE:?Set SAJO_KEYSTORE to the APK signing keystore path}"
: "${SAJO_KEY_ALIAS:=sajo}"
: "${SAJO_KEY_PASSWORD:?Set SAJO_KEY_PASSWORD to the signing password}"
destination=${1:?"Pass the output .apk path"}
scratch=$(mktemp -d)
trap 'find "$scratch" -depth -delete' EXIT
mkdir -p "$scratch/classes" "$scratch/dex"
"$tools/aapt2" compile --dir "$root/android/res" -o "$scratch/res.zip"
"$tools/aapt2" link -I "$platform" --manifest "$root/android/AndroidManifest.xml" \
  -A "$root/public" -o "$scratch/resources.apk" "$scratch/res.zip"
mapfile -t sources < <(find "$root/android/src" -name '*.java')
javac --release 8 -classpath "$platform" -d "$scratch/classes" "${sources[@]}"
jar cf "$scratch/java.jar" -C "$scratch/classes" .
"$tools/d8" --min-api 28 --lib "$platform" --output "$scratch/dex" "$scratch/java.jar"
cp "$scratch/resources.apk" "$scratch/unsigned.apk"
(cd "$scratch/dex" && jar uf "$scratch/unsigned.apk" classes.dex)
"$tools/zipalign" -f 4 "$scratch/unsigned.apk" "$scratch/aligned.apk"
"$tools/apksigner" sign --ks "$SAJO_KEYSTORE" --ks-key-alias "$SAJO_KEY_ALIAS" \
  --ks-pass env:SAJO_KEY_PASSWORD --v4-signing-enabled false --out "$destination" "$scratch/aligned.apk"
"$tools/apksigner" verify "$destination"
