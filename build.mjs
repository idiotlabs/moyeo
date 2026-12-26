import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist/fonts', { recursive: true });
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, target: 'es2020', format: 'iife', outfile: 'dist/app.js', legalComments: 'inline' });
let css = '';
for (const pkg of ['jua', 'gowun-dodum']) {
  const dir = `node_modules/@fontsource/${pkg}/`;
  cpSync(dir + 'LICENSE', `dist/fonts/${pkg}-OFL.txt`);
  css += readFileSync(dir + 'index.css', 'utf8').replace(/, url\([^)]*\.woff\) format\('woff'\)/g, '').replace(/url\(\.\/files\/([^)]+)\)/g, (_, f) => { cpSync(dir + 'files/' + f, 'dist/fonts/' + f); return `url(fonts/${f})`; });
}
writeFileSync('dist/style.css', css + readFileSync('src/style.css', 'utf8'));
for (const f of ['index.html', 'icon.svg']) cpSync('src/' + f, 'dist/' + f);
for (const f of ['og.png', 'icon-180.png']) try { cpSync('src/' + f, 'dist/' + f); } catch { console.warn('없음:', f); }
writeFileSync('dist/.nojekyll', '');
writeFileSync('dist/robots.txt', 'User-agent: *\nAllow: /\n');
