import logo from '@/assets/logo-mark.png';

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
