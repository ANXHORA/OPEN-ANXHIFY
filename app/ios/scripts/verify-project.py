"""Windows-side checks for the iOS project, run after `pnpm build && cap sync ios`.

    python app/ios/scripts/verify-project.py

Reads ios/App/App/Info.plist, App.entitlements, the asset catalog, project.pbxproj
and the synced web assets. Needs Pillow (`pip install pillow`). It cannot and does
not compile anything - Swift, storyboards and signing only happen in Xcode.
"""

import json
import os
import re
import sys
import plistlib

from PIL import Image

IOS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(IOS, 'App', 'App')
ok = True


def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name + (' - ' + str(extra) if extra else ''))
    if not cond:
        ok = False


# Info.plist
info = plistlib.load(open(os.path.join(APP, 'Info.plist'), 'rb'))
check('Info.plist parses', isinstance(info, dict))
check('CFBundleDisplayName == ANXHIFY', info.get('CFBundleDisplayName') == 'ANXHIFY', info.get('CFBundleDisplayName'))
check('CFBundleShortVersionString is $(MARKETING_VERSION)', info.get('CFBundleShortVersionString') == '$(MARKETING_VERSION)')
url_types = info.get('CFBundleURLTypes', [])
schemes = [s for t in url_types for s in t.get('CFBundleURLSchemes', [])]
check('CFBundleURLTypes has scheme anxhify', 'anxhify' in schemes, schemes)
check('UIBackgroundModes has audio', 'audio' in info.get('UIBackgroundModes', []), info.get('UIBackgroundModes'))
orients = info.get('UISupportedInterfaceOrientations', [])
check('portrait + landscape', 'UIInterfaceOrientationPortrait' in orients and 'UIInterfaceOrientationLandscapeLeft' in orients, orients)
check('iPad orientations all four', len(info.get('UISupportedInterfaceOrientations~ipad', [])) == 4)
check('UIViewControllerBasedStatusBarAppearance true', info.get('UIViewControllerBasedStatusBarAppearance') is True)
check('no ATS exceptions (none needed)', 'NSAppTransportSecurity' not in info)
check('scene delegate wired', '$(PRODUCT_MODULE_NAME).SceneDelegate' in json.dumps(info, default=str))

# Entitlements
ent = plistlib.load(open(os.path.join(APP, 'App.entitlements'), 'rb'))
domains = ent.get('com.apple.developer.associated-domains', [])
check('entitlements: applinks:anxhify.anxhora.shop', 'applinks:anxhify.anxhora.shop' in domains, domains)

# Icon
icon_path = os.path.join(APP, 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-1024.png')
icon = Image.open(icon_path)
check('AppIcon 1024x1024', icon.size == (1024, 1024), icon.size)
check('AppIcon RGB (no alpha)', icon.mode == 'RGB' and 'A' not in icon.getbands() and 'transparency' not in icon.info, icon.mode)
ic = json.load(open(os.path.join(APP, 'Assets.xcassets', 'AppIcon.appiconset', 'Contents.json')))
files = [i.get('filename') for i in ic['images']]
check('AppIcon Contents.json -> AppIcon-1024.png', files == ['AppIcon-1024.png'], files)
for f in files:
    check('AppIcon file exists ' + f, os.path.exists(os.path.join(APP, 'Assets.xcassets', 'AppIcon.appiconset', f)))
sp = json.load(open(os.path.join(APP, 'Assets.xcassets', 'Splash.imageset', 'Contents.json')))
for i in sp['images']:
    p = os.path.join(APP, 'Assets.xcassets', 'Splash.imageset', i['filename'])
    im = Image.open(p)
    check('Splash ' + i['filename'] + ' 2732 RGB', im.size == (2732, 2732) and im.mode == 'RGB', (im.size, im.mode))
    px = im.getpixel((0, 0))
    check('Splash corner black', px == (0, 0, 0), px)

# project.pbxproj
pbx = open(os.path.join(IOS, 'App', 'App.xcodeproj', 'project.pbxproj'), encoding='utf-8').read()
check('pbxproj references App.entitlements', 'App.entitlements' in pbx and 'CODE_SIGN_ENTITLEMENTS = App/App.entitlements' in pbx)
check('pbxproj MARKETING_VERSION 3.3.6 in both configs', pbx.count('MARKETING_VERSION = 3.3.6;') == 2)
check('pbxproj bundle id com.anxhora.anxhify', pbx.count('PRODUCT_BUNDLE_IDENTIFIER = com.anxhora.anxhify;') == 2)
check('pbxproj deployment target 15.0', pbx.count('IPHONEOS_DEPLOYMENT_TARGET = 15.0;') == 4)
check('pbxproj TARGETED_DEVICE_FAMILY 1,2', pbx.count('TARGETED_DEVICE_FAMILY = "1,2";') == 2)
check('pbxproj ASSETCATALOG AppIcon', pbx.count('ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;') == 2)
check('pbxproj lists AppDelegate.swift + SceneDelegate.swift', 'AppDelegate.swift in Sources' in pbx and 'SceneDelegate.swift in Sources' in pbx)
check('pbxproj assets + LaunchScreen', 'Assets.xcassets in Resources' in pbx and 'LaunchScreen.storyboard in Resources' in pbx)

# Swift
sw = open(os.path.join(APP, 'AppDelegate.swift'), encoding='utf-8').read()
check('AppDelegate: AVAudioSession playback', 'setCategory(.playback' in sw)
check('AppDelegate: forwards open url to ApplicationDelegateProxy', 'ApplicationDelegateProxy.shared.application(app, open: url' in sw)
sc = open(os.path.join(APP, 'SceneDelegate.swift'), encoding='utf-8').read()
check('SceneDelegate: SceneDelegateProxy openURLContexts', 'SceneDelegateProxy.shared.scene(scene, openURLContexts:' in sc)
check('SceneDelegate: SceneDelegateProxy continue userActivity', 'SceneDelegateProxy.shared.scene(scene, continue:' in sc)

# Built web assets in the iOS project (from `cap sync ios`)
pub = os.path.join(APP, 'public')
idx = os.path.join(pub, 'index.html')
check('ios/App/App/public/index.html exists', os.path.exists(idx), os.path.getsize(idx) if os.path.exists(idx) else 0)
assets = os.path.join(pub, 'assets')
js = [f for f in os.listdir(assets) if f.endswith('.js')] if os.path.isdir(assets) else []
check('ios/App/App/public/assets has JS bundles', len(js) > 0, len(js))
cfg_path = os.path.join(APP, 'capacitor.config.json')
if os.path.exists(cfg_path):
    cfg = json.load(open(cfg_path, encoding='utf-8'))
    check('capacitor.config.json appId', cfg.get('appId') == 'com.anxhora.anxhify')
    check('capacitor.config.json allowNavigation under server', 'allowNavigation' in cfg.get('server', {}), list(cfg.get('server', {}).keys()))
    check('capacitor.config.json ios.contentInset always', cfg.get('ios', {}).get('contentInset') == 'always')
    check('capacitor.config.json plugins', 'AppPlugin' in cfg.get('packageClassList', []) and 'CAPBrowserPlugin' in cfg.get('packageClassList', []), cfg.get('packageClassList'))
else:
    check('capacitor.config.json exists (run `pnpm exec cap sync ios`)', False)

# Package.swift local plugin paths resolve
pkg = open(os.path.join(IOS, 'App', 'CapApp-SPM', 'Package.swift'), encoding='utf-8').read()
bad = []
for m in re.finditer(r'path: "([^"]+)"', pkg):
    rel = m.group(1)
    full = os.path.normpath(os.path.join(IOS, 'App', 'CapApp-SPM', rel))
    if not os.path.isdir(full):
        bad.append(rel)
check('Package.swift local plugin paths exist', not bad, bad)

print('RESULT:', 'ALL PASS' if ok else 'FAILURES')
sys.exit(0 if ok else 1)
