#!/usr/bin/env bash
# Builds a self-contained (Release, JS bundled) iOS Simulator .app and zips it.
# Requires macOS + Xcode + CocoaPods already installed (`pod install` in example/ios).
set -euo pipefail

cd "$(dirname "$0")/../ios"

WORKSPACE="NitroPoseExercisesExample.xcworkspace"
SCHEME="NitroPoseExercisesExample"
DERIVED="build/DerivedData"
OUT_ZIP="build/GymForEveryone-simulator.zip"

mkdir -p build
echo "Running xcodebuild (full log: example/ios/build/xcodebuild.log)..."
if ! xcodebuild \
  -workspace "$WORKSPACE" \
  -scheme "$SCHEME" \
  -configuration Release \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$DERIVED" \
  CODE_SIGNING_ALLOWED=NO \
  COMPILER_INDEX_STORE_ENABLE=NO \
  build > build/xcodebuild.log 2>&1; then
  echo "xcodebuild failed. Errors:" >&2
  grep -E 'error:' build/xcodebuild.log | head -n 50 >&2 || true
  echo "--- last 120 lines ---" >&2
  tail -n 120 build/xcodebuild.log >&2
  exit 1
fi
grep -E '\*\* BUILD' build/xcodebuild.log || true

APP_PATH=$(find "$DERIVED/Build/Products/Release-iphonesimulator" -maxdepth 1 -name '*.app' | head -n 1)
if [[ -z "$APP_PATH" ]]; then
  echo "No .app produced; see example/ios/build/xcodebuild.log" >&2
  tail -n 80 build/xcodebuild.log >&2 || true
  exit 1
fi

# The same app from an Intel and from an Apple silicon machine (R23).
EXECUTABLE=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP_PATH/Info.plist")
echo "Architectures: $(lipo -archs "$APP_PATH/$EXECUTABLE")"

rm -f "$OUT_ZIP"
(cd "$(dirname "$APP_PATH")" && ditto -c -k --sequesterRsrc --keepParent "$(basename "$APP_PATH")" "$OLDPWD/$OUT_ZIP")
echo "Simulator app: $APP_PATH"
echo "Zipped to: example/ios/$OUT_ZIP"
