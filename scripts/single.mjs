// Zabalí dist/ do jediného HTML (.single/index.html) – pro rychlé sdílení prototypu.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const read = (p) => readFileSync(`dist/${p.replace('./', '')}`, 'utf8');
let html = readFileSync('dist/index.html', 'utf8');
let script = '';
html = html
  .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, p) => { script = read(p).replaceAll('</script', '<\\/script'); return ''; })
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, p) => `<style>${read(p)}</style>`)
  .replace(/<link rel="(manifest|icon)"[^>]*>\s*/g, '')
  .replace('</body>', () => `<script type="module">${script}</script></body>`);
mkdirSync('.single', { recursive: true });
writeFileSync('.single/index.html', html);
