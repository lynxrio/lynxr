#!/bin/bash
# Run from a clean release checkout on a signing Mac. No upload or install.
set -euo pipefail
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
cd "$(dirname "$0")/.."
[[ "$(uname -s)" == Darwin ]] || { echo "An Xcode signing Mac is required." >&2; exit 1; }
[[ ! -e ios ]] || { echo "Use a fresh checkout without generated ios/ files." >&2; exit 1; }
: "${LYNXR_PREVIEW_BUILD_NUMBER:?Confirm the next unused version 1.0.1 build in App Store Connect}"
: "${EXPO_PUBLIC_SUPABASE_URL:?Set the approved production URL}"
: "${EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:?Set the production publishable key}"
: "${EXPO_PUBLIC_CREATOR_QUEUE_RELEASE:?Verify the coordinated writer release first}"
export LYNXR_RELEASE=1 LYNXR_DISABLE_SHARE_EXTENSION=1 EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW=1
export EXPO_PUBLIC_APP_STORE_RELEASE=1 EXPO_PUBLIC_LOCAL_TEST=0 EXPO_PUBLIC_POSTHOG_ENABLED=0
export EXPO_NO_DOTENV=1 CI=1
out="$PWD/.build/design-$LYNXR_PREVIEW_BUILD_NUMBER"
[[ ! -e "$out" ]] || { echo "Build output already exists." >&2; exit 1; }
npm ci --no-audit --no-fund
npm run typecheck
npm test
node_modules/.bin/expo prebuild --platform ios --no-install
(cd ios && pod install)
mkdir -p "$out"
xcodebuild -workspace ios/Lynxr.xcworkspace -scheme Lynxr -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$out/Lynxr.xcarchive" \
  DEVELOPMENT_TEAM=G2JZAB7Q74 CODE_SIGNING_ALLOWED=NO archive
app="$out/Lynxr.xcarchive/Products/Applications/Lynxr.app"
check_plist() { [[ "$(plutil -extract "$1" raw "$app/Info.plist")" == "$2" ]] || { echo "Unexpected $1" >&2; exit 1; }; }
check_plist CFBundleIdentifier io.lynxr.mobile
check_plist CFBundleShortVersionString 1.0.1
check_plist CFBundleVersion "$LYNXR_PREVIEW_BUILD_NUMBER"
# Xcode-managed App Store profiles are applied by distribution export, not a
# manually signed development archive. Verify the actual exported application.
cat > "$out/export.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>export</string>
<key>teamID</key><string>G2JZAB7Q74</string>
<key>signingStyle</key><string>automatic</string>
<key>manageAppVersionAndBuildNumber</key><false/>
<key>testFlightInternalTestingOnly</key><true/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$out/Lynxr.xcarchive" \
  -exportOptionsPlist "$out/export.plist" -exportPath "$out/export"
mkdir "$out/signed-check"
unzip -q "$out/export/"*.ipa -d "$out/signed-check"
app="$out/signed-check/Payload/Lynxr.app"
check_plist CFBundleIdentifier io.lynxr.mobile
check_plist CFBundleShortVersionString 1.0.1
check_plist CFBundleVersion "$LYNXR_PREVIEW_BUILD_NUMBER"
codesign -dv "$app" 2>&1 | grep -Fx 'TeamIdentifier=G2JZAB7Q74'
codesign --verify --deep --strict "$app"
shasum -a 256 "$out/export/"*.ipa
