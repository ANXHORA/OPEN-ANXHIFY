// Renders the web app's PNG icons (PWA + apple-touch) from app/public/favicon.svg.
// Run from anxhify-web: node scripts/gen-web-icons.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(fileURLToPath(new URL('../extension/package.json', import.meta.url)));
const { Resvg } = require('@resvg/resvg-js');

const source = readFileSync(new URL('../app/public/favicon.svg', import.meta.url), 'utf8');
const outDir = fileURLToPath(new URL('../app/public/icons/', import.meta.url));
mkdirSync(outDir, { recursive: true });

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180], ['icon-maskable-512.png', 512]]) {
  const png = new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(`${outDir}${name}`, png);
  console.log(`app/public/icons/${name}`);
}
