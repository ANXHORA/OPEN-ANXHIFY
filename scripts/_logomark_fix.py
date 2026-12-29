p = r'F:\ACCIO\anxhify-web\app\src\components\icons\LogoMark.tsx'
s = open(p, encoding='utf-8').read()
s = s.replace("style={{ display: 'inline-flex', width: size, height: (size * 484) / 730 }}",
              "style={{ display: 'inline-flex', width: size, height: size }}")
open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('logomark aspect -> square')
