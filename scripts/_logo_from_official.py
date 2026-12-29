from PIL import Image

src = Image.open(r'F:\ACCIO\ANXHIFY\brand-assets\web-app-manifest-512x512.png').convert('RGB')
w, h = src.size
out = Image.new('RGBA', (w, h))
sp = src.load()
op = out.load()
for y in range(h):
    for x in range(w):
        r, g, b = sp[x, y]
        lum = (r * 299 + g * 587 + b * 114) // 1000
        alpha = 255 - lum
        op[x, y] = (255, 255, 255, alpha)
out.save(r'F:\ACCIO\anxhify-web\app\src\assets\logo-mark.png')
print('logo-mark.png written', out.size)
