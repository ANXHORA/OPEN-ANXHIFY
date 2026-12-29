import os, shutil
from PIL import Image

SRC = r'F:\ACCIO\ANXHIFY\brand-assets'
pub = r'F:\ACCIO\anxhify-web\app\public\brand'
os.makedirs(pub, exist_ok=True)

for name in ['favicon.svg', 'favicon.ico', 'favicon-96x96.png', 'apple-touch-icon.png']:
    shutil.copyfile(os.path.join(SRC, name), os.path.join(pub, name))

shutil.copyfile(os.path.join(SRC, 'web-app-manifest-192x192.png'), os.path.join(pub, 'icon-192.png'))
shutil.copyfile(os.path.join(SRC, 'web-app-manifest-512x512.png'), os.path.join(pub, 'icon-512.png'))

manifest = '''{
  "name": "ANXHIFY",
  "short_name": "ANXHIFY",
  "icons": [
    { "src": "icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "maskable" },
    { "src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "theme_color": "#ffffff",
  "background_color": "#ffffff",
  "display": "standalone",
  "start_url": "./"
}
'''
open(os.path.join(pub, 'manifest.webmanifest'), 'w', encoding='utf-8', newline='\n').write(manifest)

# extension icons from the official 512 logo
ext_icon_dir = r'F:\ACCIO\anxhify-web\extension\public\icon'
if os.path.isdir(ext_icon_dir):
    src = Image.open(os.path.join(SRC, 'web-app-manifest-512x512.png')).convert('RGBA')
    for f in os.listdir(ext_icon_dir):
        if f.endswith('.png'):
            size = int(f.split('.')[0])
            src.resize((size, size), Image.LANCZOS).save(os.path.join(ext_icon_dir, f))
    print('extension icons regenerated:', sorted(os.listdir(ext_icon_dir)))

# index.html links
p = r'F:\ACCIO\anxhify-web\app\index.html'
s = open(p, encoding='utf-8').read()
s = s.replace('<link rel="icon" type="image/svg+xml" href="/brand/favicon.svg" />',
              '<link rel="icon" href="/brand/favicon.ico" sizes="any" />\n'
              '    <link rel="icon" type="image/svg+xml" href="/brand/favicon.svg" />\n'
              '    <link rel="icon" type="image/png" sizes="96x96" href="/brand/favicon-96x96.png" />')
s = s.replace('href="/brand/icons/apple-touch-icon.png"', 'href="/brand/apple-touch-icon.png"')
s = s.replace('content="/brand/icons/icon-512.png"', 'content="/brand/icon-512.png"')
open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('brand assets + index links updated')
