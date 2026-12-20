#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v xcrun >/dev/null; then
  echo "Run on a Mac with Xcode and an iOS simulator runtime." >&2
  exit 1
fi
if [[ -x node_modules/.bin/cap ]]; then
  npm run sync
elif [[ ! -f ios/App/App/public/index.html ]]; then
  echo "Install the locked npm dependencies before running from a fresh checkout." >&2
  exit 1
fi
device=${SIMULATOR_UDID:-$(xcrun simctl list devices available -j | python3 -c '
import json,sys
phones=[d for k,ds in json.load(sys.stdin)["devices"].items() if ".iOS-" in k for d in ds if d["name"].startswith("iPhone")]
if not phones: sys.exit("No available iPhone simulator.")
print(next((d for d in phones if d["state"]=="Booted"),phones[-1])["udid"])')}
build="$PWD/ios/DerivedData"
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "platform=iOS Simulator,id=$device" -derivedDataPath "$build" build
xcrun simctl bootstatus "$device" -b
open -a Simulator
xcrun simctl install "$device" "$build/Build/Products/Debug-iphonesimulator/App.app"
xcrun simctl launch "$device" com.cdxker.moodyboards
xcrun simctl get_app_container "$device" com.cdxker.moodyboards app
if [[ "${1:-}" != "--record" ]]; then exit 0; fi

# Keep the regular installation and its preferences intact.
out="$PWD/Simulator-guide-$(date +%Y%m%d-%H%M%S).mp4"
stage=$(mktemp -d)
recorder=""
cleanup() {
  if [[ -n "$recorder" ]]; then
    kill -INT "$recorder" 2>/dev/null || true
    wait "$recorder" || true
  fi
  rm -rf "$stage"
}
trap cleanup EXIT
cp -R ios/App "$stage/App"
cp ios/debug.xcconfig "$stage/"
mv "$stage/App/App/public" "$stage/original"
python3 recording/prepare.py "$stage/App/App/public"
cp "$stage/original"/cordova*.js "$stage/App/App/public/"
demo=com.cdxker.moodyboards.guide
xcodebuild -project "$stage/App/App.xcodeproj" -scheme App -configuration Debug \
  -destination "platform=iOS Simulator,id=$device" -derivedDataPath "$stage/build" \
  PRODUCT_BUNDLE_IDENTIFIER="$demo" build
xcrun simctl install "$device" "$stage/build/Build/Products/Debug-iphonesimulator/App.app"
xcrun simctl get_app_container "$device" "$demo" app
# Start on the demo screen to avoid capturing any live library content.
xcrun simctl launch --terminate-running-process "$device" "$demo"
sleep 2
xcrun simctl io "$device" recordVideo --codec=h264 "$out" &
recorder=$!
sleep 1
kill -0 "$recorder"
xcrun simctl launch --terminate-running-process "$device" "$demo"
sleep 54
kill -INT "$recorder"
wait "$recorder" || [[ $? -eq 130 ]]
recorder=""
test -s "$out"
xcrun simctl io "$device" screenshot "${out%.mp4}-final.png"
printf 'Review the recording at %s\n' "$out"
