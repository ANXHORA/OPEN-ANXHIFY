import re

src = open(r'F:\ACCIO\convx-src\Convx-1.5.2\app\src\main\kotlin\com\anxhora\anxhify\constants\AnxhoraId.kt', encoding='utf-8').read()
url = re.search(r'SUPABASE_URL\s*=\s*"([^"]+)"', src).group(1)
anon = re.search(r'SUPABASE_ANON_KEY\s*=\s*"([^"]+)"', src).group(1)

ts = (
    "// ANXHORA ID backend (same project the Android app talks to).\n"
    "// The anon key is the public, RLS-scoped key - it ships in every ANXHIFY client.\n"
    f"export const ANXHORA_SUPABASE_URL = '{url}';\n"
    f"export const ANXHORA_SUPABASE_ANON_KEY = '{anon}';\n"
)
open(r'F:\ACCIO\anxhify-web\app\src\anxhora\config.ts', 'w', encoding='utf-8', newline='\n').write(ts)
print('config.ts written, url host:', url.split('//')[1][:12] + '…')
