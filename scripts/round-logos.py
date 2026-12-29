from PIL import Image, ImageDraw
import base64, io, os

SRC = r'F:\ACCIO\ANXHIFY\brand-assets\web-app-manifest-512x512.png'
src = Image.open(SRC).convert('L')
# glyph bbox = dark pixels
mask = src.point(lambda v: 255 if v < 128 else 0)
bbox = mask.getbbox()
glyph = src.crop(bbox)


def round_icon(size):
    """White circle badge with the blackletter glyph inside, transparent outside."""
    s = size * 4  # supersample
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((0, 0, s - 1, s - 1), fill=(255, 255, 255, 255))
    inner = int(s * 0.70)
    gw, gh = glyph.size
    scale = min(inner / gw, inner / gh)
    nw, nh = int(gw * scale), int(gh * scale)
    g = glyph.resize((nw, nh), Image.LANCZOS).convert('RGBA')
    # black glyph, transparent where white
    g.putalpha(Image.eval(glyph.resize((nw, nh), Image.LANCZOS), lambda v: 255 - v))
    g.putdata([(0, 0, 0, a) for (_, _, _, a) in g.getdata()])
    img.alpha_composite(g, ((s - nw) // 2, (s - nh) // 2))
    return img.resize((size, size), Image.LANCZOS)


def save(img, path):
    img.save(path)
    print(path, img.size)


pub = r'F:\ACCIO\anxhify-web\app\public\brand'
save(round_icon(512), os.path.join(pub, 'icon-512.png'))
save(round_icon(192), os.path.join(pub, 'icon-192.png'))
save(round_icon(180), os.path.join(pub, 'apple-touch-icon.png'))
save(round_icon(96), os.path.join(pub, 'favicon-96x96.png'))
save(round_icon(256), os.path.join(pub, 'icon-round-256.png'))

# favicon.ico multi-size
ico_sizes = [(16, 16), (32, 32), (48, 48)]
round_icon(256).save(os.path.join(pub, 'favicon.ico'), sizes=ico_sizes)
print('favicon.ico written')

# favicon.svg with embedded round png
buf = io.BytesIO()
round_icon(256).save(buf, format='PNG')
b64 = base64.b64encode(buf.getvalue()).decode()
svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">'
       '<image width="256" height="256" href="data:image/png;base64,' + b64 + '"/></svg>')
open(os.path.join(pub, 'favicon.svg'), 'w', encoding='utf-8', newline='\n').write(svg)
print('favicon.svg written')

# extension icons
ext = r'F:\ACCIO\anxhify-web\extension\public\icon'
for f in sorted(os.listdir(ext)):
    if f.endswith('.png'):
        size = int(f.split('.')[0])
        save(round_icon(size), os.path.join(ext, f))

# in-app mark: round badge
save(round_icon(512), r'F:\ACCIO\anxhify-web\app\src\assets\logo-mark.png')
print('done')
