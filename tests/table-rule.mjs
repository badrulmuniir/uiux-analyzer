// npm run test:table -> the header-row rule for tables, on the built site of every template.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { runReact } from '../lib/agent5/react.mjs';
import { serveDir } from '../lib/agent5/checks.mjs';

const row = (tag, cells) => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
const HTML = `<!doctype html><html lang="en"><head><title>Tables</title></head><body><header><a href="index.html">Corner Shop</a></header><main><h1>Tables</h1><h2>Hours</h2>
<table>${row('th', ['Item', 'Price'])}${row('td', ['Tea', '2.00'])}</table>
<table>${row('td', ['Day', 'Open', 'Close'])}${row('td', ['Saturday', '6:00 am', '2:00 pm'])}</table>
<table>${row('td', ['We are closed on every public holiday of the year', 'Ask us'])}${row('td', ['Sunday', '7:00 am'])}</table>
</main></body></html>`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-table-'));
let browser;
try {
  fs.mkdirSync(path.join(dir, 'upload'));
  fs.writeFileSync(path.join(dir, 'upload', 'index.html'), HTML);
  browser = await chromium.launch();
  for (const template of ['minimal', 'sidebar', 'pill', 'floatbar']) {
    const jobDir = path.join(dir, template);
    const { react, ok } = await runReact({ fixedDir: path.join(dir, 'upload'), entry: 'index.html', template, jobDir, skipAi: true });
    assert.equal(ok, true, `${template}: ${react.stopReason}`);
    assert.equal(react.contentKeptPct, 100);
    assert.deepEqual(react.improvements, ['table 2: first row made the header row']);
    assert.equal(react.tableWarnings.length, 1);
    assert.match(react.tableWarnings[0], /^table 3 has no header cells/);

    const server = await serveDir(path.join(jobDir, 'react-site', 'dist'));
    const page = await browser.newPage();
    await page.goto(`${server.url}/`);
    const tables = await page.$$eval('table', (all) => all.map((t) => ({
      head: [...t.querySelectorAll('thead th')].map((c) => `${c.getAttribute('scope')}:${c.textContent}`),
      th: t.querySelectorAll('th').length,
      cells: [...t.querySelectorAll('th,td')].map((c) => c.textContent),
    })));
    await page.close();
    await server.close();
    assert.equal(tables[0].th, 2, 'with headers: kept');
    assert.deepEqual(tables[1].head, ['col:Day', 'col:Open', 'col:Close'], 'header-like first row: promoted');
    assert.equal(tables[1].th, 3);
    assert.deepEqual(tables[1].cells, ['Day', 'Open', 'Close', 'Saturday', '6:00 am', '2:00 pm'], 'same words');
    assert.equal(tables[2].th, 0, 'not header-like: left alone');
    assert.equal(tables[2].cells.length, 4);
    console.log(`PASS ${template}: with headers, header-like first row, not header-like`);
  }
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
