// npm run test:headings -> headings that hold a link or other elements, above all inside lists, stay headings on the
// built site of every template. Made-up page. No AI calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { runReact } from '../lib/agent5/react.mjs';
import { compareContent, serveDir } from '../lib/agent5/checks.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const pic = (n) => `<div><a href="posts/${n}/"><img src="p.png" alt="Picture ${n}"></a></div>`;
const post = (n, title) => `<li><div>${pic(n)}<div><h2><a href="posts/${n}/">${title}</a></h2><p>About ${title.toLowerCase()} in a few words.</p></div></div></li>`;
const HTML = `<!doctype html><html lang="en"><head><title>Garden notes</title></head><body><header><a href="index.html">Garden notes</a></header>
<main><h1>Garden notes</h1>
<ul>${post(1, 'Sowing beans')}${post(2, 'Saving seed')}${post(3, 'Turning compost')}</ul>
<h2><a href="#top">Short <em>answers</em></a></h2>
<ul><li><h3><a href="#top">When to water</a></h3><p>Early, before the sun is high.</p></li><li><h3><span>What</span> <strong>to feed</strong></h3><p>Very little.</p></li></ul>
<ol><li><h3><a href="#top">Dig the bed</a></h3><p>One spade deep.</p></li><li><h3>Rake it level</h3></li></ol>
<h2>Beds</h2><figure>${[4, 5, 6, 7].map((n) => `<figure><img src="p.png" alt="Bed ${n}"></figure>`).join('')}<figcaption>Four beds in June</figcaption></figure>
<figure><a href="plan/"><img src="/p.png" alt="The plan"></a></figure>
<h2>Tools</h2><ul><li>A trowel</li><li>A <a href="#top">watering can</a></li></ul>
</main></body></html>`;
const WANT = [['H2', 'Sowing beans', true], ['H2', 'Saving seed', true], ['H2', 'Turning compost', true], ['H2', 'Short answers', true],
  ['H3', 'When to water', true], ['H3', 'What to feed', false], ['H3', 'Dig the bed', true], ['H3', 'Rake it level', false]];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-headings-'));
let browser;
try {
  fs.mkdirSync(path.join(dir, 'upload'));
  fs.writeFileSync(path.join(dir, 'upload', 'index.html'), HTML);
  fs.writeFileSync(path.join(dir, 'upload', 'p.png'), PNG);
  browser = await chromium.launch();
  for (const template of ['floatbar', 'sidebar', 'bigname']) {
    const jobDir = path.join(dir, template);
    const { react, ok } = await runReact({ fixedDir: path.join(dir, 'upload'), entry: 'index.html', template, jobDir, skipAi: true });
    assert.equal(ok, true, `${template}: ${react.stopReason}`);
    assert.equal(react.checks.content, 'pass', `${template}: ${react.stopReason}`);
    const server = await serveDir(path.join(jobDir, 'react-site', 'dist'));
    const page = await browser.newPage();
    await page.goto(`${server.url}/`);
    await page.locator('h1').waitFor();
    const got = await page.$$eval('h2, h3', (all) => all.map((h) => [h.tagName, h.textContent.replace(/\s+/g, ' ').trim(), !!h.querySelector('a[href]')]));
    for (const w of WANT) assert.ok(got.some((g) => g.join('|') === w.join('|')), `${template}: missing ${w.join(' ')} in ${JSON.stringify(got)}`);
    assert.equal(await page.locator('main ol > li h3').count(), 2, `${template}: the numbered list stays numbered`);
    assert.equal(await page.locator('main img[alt^="Picture"]').count(), 3, `${template}: the pictures in the list are kept`);
    assert.equal(await page.locator('main figure figure img[alt^="Bed"]').count(), 4, `${template}: every picture of the gallery is kept`);
    assert.equal(await page.getByText('Four beds in June').count(), 1, `${template}: the gallery keeps its caption`);
    assert.equal(await page.locator('main a[href="plan/"] img[alt="The plan"]').count(), 1, `${template}: a linked picture in a figure keeps its link`);
    await page.locator('img[alt="The plan"]').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => { const i = document.querySelector('img[alt="The plan"]'); return i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 })
      .catch(() => assert.fail(`${template}: a picture written from the site's top ("/p.png") does not load`));
    await page.close();
    await server.close();
    console.log(`PASS ${template}: linked headings in lists are headings, with their links, lists and pictures`);
  }
  // the content check itself still fails when a heading is only text, or is gone
  const source = { text: 'Sowing beans', heads: [[2, 'Sowing beans']], links: [], imgs: [], labels: [] };
  for (const [text, what] of [['Sowing beans', 'only text'], ['', 'gone']]) {
    const res = compareContent(source, { ...source, text, heads: [] });
    assert.equal(res.pass, false, what);
    assert.equal(res.misses[0].kind, 'heading', what);
  }
  console.log('PASS the content check still fails for a heading that is only text or is missing');
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
