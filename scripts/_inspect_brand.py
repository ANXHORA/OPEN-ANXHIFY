import re
s = open(r'F:\ACCIO\ANXHIFY\brand-assets\favicon.svg', encoding='utf-8').read()
print('len', len(s))
print('paths', len(re.findall(r'<path', s)))
print('rects', len(re.findall(r'<rect', s)))
print('fills', set(re.findall(r'fill="([^"]+)"', s)))
print('viewBox', re.findall(r'viewBox="([^"]+)"', s)[:2])
i = s.find('<path')
print(s[i:i+300])
