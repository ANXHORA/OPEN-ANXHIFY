p = r'F:\ACCIO\anxhify-web\extension\site.config.ts'
s = open(p, encoding='utf-8').read()
old = "export const PRODUCTION_ORIGIN = 'https://anxhify.anxhora.shop';"
new = ("export const PRODUCTION_ORIGIN = 'https://anxhify.anxhora.shop';\n"
       "\n"
       "/** The web player is served under /web on this host. */\n"
       "const WEB_PLAYER_ORIGIN = 'https://web.anxhify.anxhora.shop';")
assert s.count(old) == 1
s = s.replace(old, new)
old2 = "  [PRODUCTION_ORIGIN, PAGES_ORIGIN, ...(process.env.ANXHIFY_STORE_BUILD === '1' ? [] : [DEV_ORIGIN])].join(',')"
new2 = "  [PRODUCTION_ORIGIN, WEB_PLAYER_ORIGIN, PAGES_ORIGIN, ...(process.env.ANXHIFY_STORE_BUILD === '1' ? [] : [DEV_ORIGIN])].join(',')"
assert s.count(old2) == 1
s = s.replace(old2, new2)
open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('web player origin added to extension origins')
