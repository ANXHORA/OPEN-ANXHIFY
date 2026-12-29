p = r'F:\ACCIO\anxhify-web\app\index.html'
s = open(p, encoding='utf-8').read()
s = s.replace('/favicon.svg', '/static/favicon.svg')
s = s.replace('/icons/', '/static/icons/')
s = s.replace('/manifest.webmanifest', '/static/manifest.webmanifest')
open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('index refs updated')
