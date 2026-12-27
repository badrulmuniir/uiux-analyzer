// npm run build: the normal build, then the page's content is written into dist/index.html, so it can be read
// without JavaScript.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

await build();
await build({ logLevel: 'warn', build: { ssr: 'src/prerender.jsx', outDir: 'dist-ssr', copyPublicDir: false } });
try {
  const { render } = await import(pathToFileURL(path.resolve('dist-ssr', 'prerender.js')).href);
  const { html, site } = render();
  const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const file = path.join('dist', 'index.html');
  let page = fs.readFileSync(file, 'utf8');
  const put = (mark, text) => {
    if (!page.includes(mark)) throw new Error(`prerender: ${mark} is not in index.html`);
    page = page.replace(mark, () => text);
  };
  put('<html lang="en">', `<html lang="${escape(site.lang || 'en')}">`);
  if (site.title) put('<title>Site</title>', `<title>${escape(site.title)}</title>`);
  put('<div id="root"></div>', `<div id="root">${html}</div>`);
  fs.writeFileSync(file, page);
} finally {
  fs.rmSync('dist-ssr', { recursive: true, force: true });
}
