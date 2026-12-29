p = r'F:\ACCIO\anxhify-web\app\src\pageRegistry.tsx'
s = open(p, encoding='utf-8').read()
old = "  { path: '/debug', load: () => import('@/pages/DebugPage'), skeleton: <PlainSkeleton /> },\n"
new = ("  { path: '/anxhora-auth', load: () => import('@/pages/AnxhoraAuthPage'), skeleton: <PlainSkeleton /> },\n" + old)
assert s.count(old) == 1
open(p, 'w', encoding='utf-8', newline='\n').write(s.replace(old, new))

# Account settings: ANXHORA ID card
p2 = r'F:\ACCIO\anxhify-web\app\src\pages\AccountSettingsPage.tsx'
t = open(p2, encoding='utf-8').read()
t = t.replace("import { settingsUi } from './settingsStyles';",
              "import { settingsUi } from './settingsStyles';\n"
              "import { AnxhoraIdCard } from '@/components/AnxhoraIdCard';")
old2 = "        <section className={settingsUi.group}>\n          <div className={settingsUi.integration}>\n            <Glyph Icon={SiYoutubemusic}"
assert t.count(old2) == 1, t.count(old2)
t = t.replace(old2, "        <section className={settingsUi.group}>\n          <AnxhoraIdCard />\n        </section>\n" + old2)
open(p2, 'w', encoding='utf-8', newline='\n').write(t)
print('route + account card wired')
