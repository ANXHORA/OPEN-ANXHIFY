# ANXHIFY for iPhone / iPad (Capacitor)

This is the iOS app: a Capacitor shell around the **same web player** in `app/`
(the one the Electron desktop in `desktop/` wraps). `ios/App/App/` is a normal
Xcode project — open `ios/App/App.xcodeproj` in Xcode.

| | |
| --- | --- |
| Bundle ID | `com.anxhora.anxhify` |
| Display name | ANXHIFY |
| Version | 3.3.6 (`MARKETING_VERSION`; build `CURRENT_PROJECT_VERSION` = 1) |
| Deployment target | iOS 15.0 |
| Devices | iPhone (portrait + landscape), iPad (all four orientations) |
| URL scheme | `anxhify://` (sign-in returns to `anxhify://auth/callback`) |
| Associated Domains | `applinks:anxhify.anxhora.shop` |
| Background audio | `UIBackgroundModes: audio` + `AVAudioSession` category `.playback` |

## Status: NOT built

The app has **not** been compiled, signed, run or uploaded. It was generated and
customised on a Windows machine with no macOS, no Xcode, no CocoaPods and no
Apple signing identity, so an `.ipa` cannot exist yet. Everything below is what
a Mac with Xcode has to do. What *was* verified on Windows is listed at the end.

## What the app does

- **Plays the web player**: `pnpm build` in `app/` → `pnpm exec cap sync ios`
  copies `app/dist` into `ios/App/App/public` (git-ignored, generated; the
  project is not runnable from a fresh clone until you run the sync).
- **ANXHORA ID sign-in**: the web player opens `https://id.anxhora.shop/auth/app`
  in **Safari** (via `@capacitor/browser`, `windowName: '_system'`) with
  `redirect=anxhify://auth/callback`. Safari is the browser that can follow a
  custom-scheme redirect back into an app; a WKWebView or the in-app
  `SFSafariViewController` sheet cannot. iOS hands `anxhify://auth/callback?…`
  to the app → `SceneDelegate` → Capacitor `SceneDelegateProxy` → App plugin
  `appUrlOpen` → `app/src/anxhora/nativeShell.ts` navigates to `/anxhora-auth?…`
  → the existing `AnxhoraAuthPage` stores the session (exactly what the desktop
  shell does with `loadURL` in `desktop/src/main.ts`).
- **Jam invites / universal links**: `anxhify://party/<CODE>` → `/invite/<CODE>`;
  `https://anxhify.anxhora.shop/invite/<CODE>`, `/jam/<CODE>`, `/<CODE>` → the
  same path in the player (once the apple-app-site-association is deployed, below).
- **Background playback**: `UIBackgroundModes: audio` in `Info.plist`;
  `AppDelegate.didFinishLaunching` sets the shared `AVAudioSession` category to
  `.playback` so WebKit's audio keeps playing when the app is backgrounded or the
  phone is locked.
- **Look**: AppIcon is the black-glass ANXHIFY mark (1024×1024 RGB, no alpha,
  rendered from `ic_liquid_glass_dark_foreground.png` over black); LaunchScreen
  and the Splash imageset are black with the monogram centred; status bar is
  light-on-dark and follows the player's light/dark theme at runtime.

## macOS: build, sign, upload

### 0. One-time setup

1. **Xcode 16 or newer** from the Mac App Store, then `sudo xcode-select -s /Applications/Xcode.app`
   and `sudo xcodebuild -license accept`. Capacitor 8's iOS packages resolve via
   Swift Package Manager on first open — **no CocoaPods, no `pod install`**
   (Capacitor 8's template has no Podfile and no `.xcworkspace`; the SPM
   dependencies are fetched by Xcode from `App/CapApp-SPM/Package.swift`).
2. **Apple Developer Program** team (Team ID: 10 characters, e.g. `A1B2C3D4E5`).
3. In <https://developer.apple.com/account/resources/identifiers>: create/register
   the App ID **`com.anxhora.anxhify`** and enable the **Associated Domains**
   capability on it (Background Modes does not need a capability toggle; it is
   the `UIBackgroundModes` key in `Info.plist`).
4. In App Store Connect: create the app record (iOS, name ANXHIFY, bundle ID
   `com.anxhora.anxhify`, SKU of your choice).
5. Signing: either let Xcode manage it (open the project → target *App* →
   *Signing & Capabilities* → tick *Automatically manage signing* → choose your
   Team; Xcode creates the Apple Development / Apple Distribution certificate and
   the provisioning profile), or create them by hand in the developer portal and
   import the `.p12` + `.mobileprovision` into Keychain Access / Xcode.
   The project ships with `CODE_SIGN_STYLE = Automatic` and **no**
   `DEVELOPMENT_TEAM`; set it in Xcode, or pass `DEVELOPMENT_TEAM=<TEAMID>` to
   `xcodebuild` (below).

### 1. Build the web player and sync it into the iOS project

Run after **every** change under `app/src`, `app/public`, `app/capacitor.config.ts`
or the plugin list:

```bash
corepack enable pnpm
cd anxhify-web
pnpm install                       # also recreates node_modules that Package.swift points at
cd app
pnpm typecheck && pnpm build       # app/dist  (needs app/.env.local for VITE_PARTY_SERVER_URL)
pnpm exec cap sync ios             # copies dist → ios/App/App/public, rewrites
                                   # ios/App/App/capacitor.config.json and App/CapApp-SPM/Package.swift
```

`ios/App/App/public/`, `ios/App/App/capacitor.config.json`, `ios/App/App/config.xml`
and `ios/capacitor-cordova-ios-plugins/` are git-ignored build products.

Note: `Package.swift` references the plugins through pnpm's store
(`../../../../node_modules/.pnpm/…`), so `pnpm install` at the repo root must
have run on the Mac before opening Xcode.

### 2. Archive

From `app/ios/App` (there is no `.xcworkspace` — SPM project; use `-project`):

```bash
cd app/ios/App
xcodebuild -project App.xcodeproj -scheme App \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath build/App.xcarchive \
  DEVELOPMENT_TEAM=<TEAMID> -allowProvisioningUpdates \
  archive
```

(If you later add CocoaPods or any other workspace, the same command becomes
`-workspace App.xcworkspace -scheme App …`.) Or do the same in Xcode:
*Product → Archive*, then *Distribute App → App Store Connect → Upload*.

Bump `CURRENT_PROJECT_VERSION` (build number) in the target's build settings for
every upload to App Store Connect; `MARKETING_VERSION` is 3.3.6, matching the
web/desktop/Android release.

### 3. Export the `.ipa`

`ExportOptions.plist` (App Store Connect, automatic signing):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>destination</key>
	<string>export</string>
	<key>teamID</key>
	<string>&lt;TEAMID&gt;</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>uploadSymbols</key>
	<true/>
	<key>stripSwiftSymbols</key>
	<true/>
</dict>
</plist>
```

```bash
xcodebuild -exportArchive \
  -archivePath build/App.xcarchive \
  -exportOptionsPlist ExportOptions.plist \
  -exportPath build/export
# → build/export/App.ipa
```

### 4. Upload to App Store Connect / TestFlight

Either drag `build/export/App.ipa` into the **Transporter** app (Mac App Store)
and press *Deliver*, or from the command line with an App Store Connect API key
(*Users and Access → Integrations → App Store Connect API*; the key needs the
App Manager role):

```bash
xcrun altool --upload-app \
  -f build/export/App.ipa \
  -t ios \
  --apiKey <KEYID> \
  --apiIssuer <ISSUER-UUID>
```

Then in App Store Connect → TestFlight: wait for processing, add the build to an
internal test group, and submit for review when ready. `ITSAppUsesNonExemptEncryption`
is already `false` in `Info.plist` (the app only uses standard HTTPS), so export
compliance does not need to be answered per build.

## Server: apple-app-site-association (NOT deployed yet)

Universal links (`applinks:anxhify.anxhora.shop`, in
`App/App.entitlements`) only work when the site serves
`https://anxhify.anxhora.shop/.well-known/apple-app-site-association`
**directly** — HTTPS, HTTP 200, `Content-Type: application/json`, no redirect, no
`.json` suffix. It does not exist today (checked: 404), so until it is deployed
`https://anxhify.anxhora.shop/invite/…` links open in the browser and the
`anxhify://` scheme still works.

Replace `TEAMID` with your Apple Developer Team ID (the same one as
`DEVELOPMENT_TEAM`) and serve:

```json
{
  "applinks": {
    "apps": [],
    "details": [
      {
        "appID": "TEAMID.com.anxhora.anxhify",
        "paths": ["/invite/*", "/jam/*", "/*"]
      }
    ]
  }
}
```

(iOS 13+ also accepts the component form instead of `paths`:
`"components": [{ "/": "/invite/*" }, { "/": "/jam/*" }, { "/": "/*" }]`.)

`/*` claims every path on `anxhify.anxhora.shop`, as listed above — invites,
Jam rooms and the rest of the player. Once the app is installed and the file is
live, these links open ANXHIFY; paths the player does not handle simply load the
player.

## Testing on a Mac

```bash
open ios/App/App.xcodeproj            # Run (⌘R) on a simulator or a device
xcrun simctl openurl booted "anxhify://auth/callback?access_token=TEST&refresh_token=T&expires_in=3600&state=%2F"
xcrun simctl openurl booted "anxhify://party/AB12CD"
```

Check on a **real device**: sign in with ANXHORA ID (Safari opens, returns to
the app), play music and lock the phone (audio must keep playing), rotate to
landscape, and look at the safe areas on a notched/Dynamic Island device. The
simulator does not exercise background audio or Associated Domains reliably.

## What was verified on Windows (and what was not)

Verified here (see `scripts/verify-project.py` in this folder):

- `pnpm --filter @anxhify/app typecheck` and `pnpm build` pass.
- `pnpm exec cap sync ios` runs and copies the built player into
  `ios/App/App/public` (index.html + assets), writing `capacitor.config.json`.
- `Info.plist` and `App.entitlements` parse as plist XML and carry the values above.
- `AppIcon-1024.png` is 1024×1024 RGB with no alpha channel; the Splash images are
  2732×2732 RGB with a black background.
- The Xcode project (`project.pbxproj`) references `App.entitlements`
  (`CODE_SIGN_ENTITLEMENTS`), the AppIcon asset catalog, both Swift sources and
  the LaunchScreen; version 3.3.6, bundle ID, iOS 15.0, device family 1,2.
- The new deep-link mapping is unit-tested (`app/src/anxhora/nativeShell.test.ts`).

**Not verified — impossible without macOS/Xcode:** Swift compilation of
`AppDelegate.swift` / `SceneDelegate.swift`, SPM resolution of
`capacitor-swift-pm` + plugins, storyboards and asset catalog compilation, the
sign-in round-trip through Safari and `appUrlOpen`, background audio, safe areas
and status bar behaviour, signing, archive, export, App Store Connect upload.
The `apple-app-site-association` server file is also still to be deployed.
