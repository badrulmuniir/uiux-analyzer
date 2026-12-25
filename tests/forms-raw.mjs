// Forces the raw path on form-site (after test:sites built it). Two builds:
//   1. every section and the footer forced raw: the forms must still pass the check
//   2. forms turned into bare HTML strings (what the raw path used to do): the check must FAIL
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { forceRaw } from '../lib/agent5/raw.mjs';
import { prepareSite, buildSite, unlinkModules } from '../lib/agent5/build.mjs';
import { serveDir, collect } from '../lib/agent5/checks.mjs';
import { checkBehaviour } from '../lib/agent5/behaviour.mjs';

const bareForm = (b) => ({ t: 'raw', html: `<form>${b.fields.map((f) => `<div><label for="${f.id}">${f.label}</label>${f.tag === 'input' ? `<input id="${f.id}" name="${f.name}" type="${f.type}">` : `<${f.tag} id="${f.id}" name="${f.name}"></${f.tag}>`}</div>`).join('')}<button type="submit">${b.submit}</button></form>` });

export async function run(jobDir, upload, template) {
  const stage = path.join(jobDir, 'react-extract');
  const siteDir = path.join(jobDir, 'raw-site');
  const browser = await chromium.launch();
  const source = await serveDir(upload);
  const { fields } = await collect(browser, `${source.url}/index.html`);
  const check = async (content) => {
    prepareSite(siteDir, stage, content);
    try {
      if (!buildSite(siteDir).ok) throw new Error('forced raw build failed');
      const dist = await serveDir(path.join(siteDir, 'dist'));
      try { return (await checkBehaviour(browser, `${dist.url}/`, content, fields)).forms; } finally { await dist.close(); }
    } finally { unlinkModules(siteDir); }
  };
  const forced = () => {
    const c = JSON.parse(fs.readFileSync(path.join(stage, 'content.json'), 'utf8'));
    return forceRaw(c, c.sections.map((_, i) => i), true);
  };
  try {
    const kept = await check(forced());
    const bare = forced();
    for (const part of [...bare.sections, bare.footer]) part.blocks = part.blocks.map((b) => (b.t === 'form' ? bareForm(b) : b));
    const broken = await check(bare);
    const ok = kept.pass && !broken.pass;
    console.log(`\nForced raw path on form-site (${template}): ${ok ? 'PASS' : 'FAIL'}`);
    console.log(`  everything raw, forms kept as forms: check ${kept.pass ? 'passes' : `FAILS: ${kept.problems.slice(0, 3).join('; ')}`}`);
    console.log(`  forms as bare HTML: check ${broken.pass ? 'passes (the hole is open)' : `fails, as it must (${broken.problems.length} problems)`}`);
    for (const p of broken.problems.filter((x) => x.startsWith('desktop')).slice(0, 8)) console.log(`    ${p}`);
    return ok;
  } finally { await browser.close(); await source.close(); }
}
