import io, os, re

root = r'F:\ACCIO\anxhify-web\app'

# 1. vite base from env
p = os.path.join(root, 'vite.config.ts')
s = open(p, encoding='utf-8').read()
old = "  return {\n    plugins: [react(), tailwindcss()],"
new = ("  return {\n"
       "    // Mounted under a path on the site when VITE_BASE is set (e.g. /web/).\n"
       "    base: process.env.VITE_BASE || '/',\n"
       "    plugins: [react(), tailwindcss()],")
assert s.count(old) == 1, ('vite base', s.count(old))
open(p, 'w', encoding='utf-8', newline='\n').write(s.replace(old, new))

# 2. router basename
p = os.path.join(root, 'src', 'main.tsx')
s = open(p, encoding='utf-8').read()
old = "const router = createBrowserRouter(routes);"
new = ("const basename = import.meta.env.BASE_URL.replace(/\\/$/, '');\n"
       "const router = createBrowserRouter(routes, { basename: basename || undefined });")
assert s.count(old) == 1, ('router', s.count(old))
open(p, 'w', encoding='utf-8', newline='\n').write(s.replace(old, new))

# 3. model urls follow base
p = os.path.join(root, 'src', 'lib', 'models.ts')
s = open(p, encoding='utf-8').read()
s = s.replace("const BEAT_MODEL_URL = '/models/beat_this_final0_q8.onnx';",
              "const BEAT_MODEL_URL = `${import.meta.env.BASE_URL}models/beat_this_final0_q8.onnx`;")
s = s.replace("session('/models/vocals_umxhq_int8.onnx')",
              "session(`${import.meta.env.BASE_URL}models/vocals_umxhq_int8.onnx`)")
open(p, 'w', encoding='utf-8', newline='\n').write(s)

# 4. manifest relative paths
p = os.path.join(root, 'public', 'manifest.webmanifest')
s = open(p, encoding='utf-8').read()
s = s.replace('"start_url": "/"', '"start_url": "./"')
s = s.replace('"/icons/', '"icons/')
open(p, 'w', encoding='utf-8', newline='\n').write(s)

print('deploy prep done')
