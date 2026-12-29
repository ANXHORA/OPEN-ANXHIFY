p = r'F:\ACCIO\anxhify-web\app\src\components\icons\LogoMark.tsx'
new = """import logo from '@/assets/logo-mark.png';

// ANXHIFY's official mark (brand-assets), white-on-transparent for dark surfaces.
export function LogoMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <img
      src={logo}
      alt=""
      aria-hidden="true"
      className={className}
      style={{ display: 'inline-block', width: size, height: size, objectFit: 'contain' }}
    />
  );
}
"""
open(p, 'w', encoding='utf-8', newline='\n').write(new)
print('LogoMark -> official png')
