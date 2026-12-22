// Agent 5 (React site): fixed site -> extract -> build -> check (retry content failures as raw blocks, max 3 builds).
import fs from 'node:fs';
import path from 'node:path';
import { extractSite } from './extract.mjs';
import { labelSections } from './label.mjs';
import { forceRaw, countRaw } from './raw.mjs';
import { prepareSite, writeContent, buildSite, unlinkModules } from './build.mjs';
import { checkSite } from './checks.mjs';

const MAX_BUILDS = 3;
const plainOf = (v) => JSON.stringify(v).replace(/<[^>]+>/g, ' ').replace(/\\"/g, '"').toLowerCase();

// which sections hold a missing text? (by plain-text search; null footer/header when found nowhere)
function failingSections(content, misses) {
  const idx = new Set();
  let footer = false, unlocated = 0;
  for (const m of misses) {
    const needle = m.text.toLowerCase().replace(/\s+/g, ' ');
    const hits = content.sections.map((s, i) => [i, plainOf(s)]).filter(([, t]) => t.includes(needle)).map(([i]) => i);
    if (hits.length) hits.forEach((i) => idx.add(i));
    else if (plainOf(content.footer).includes(needle)) footer = true;
    else unlocated++;
  }
  return { idx: [...idx], footer, unlocated };
}

/**
 * opts: { fixedDir, entry, jobDir, template='minimal', skipAi=false, onStep(name) , previewPath }
 * Returns { react, ok }. react = the "react" block of result.json.
 */
export async function runReact({ fixedDir, entry, jobDir, template = 'minimal', skipAi = false, onStep = () => {}, previewPath = null }) {
  const stage = path.join(jobDir, 'react-extract');
  const siteDir = path.join(jobDir, 'react-site');
  fs.rmSync(stage, { recursive: true, force: true });

  onStep('extract');
  const entryAbs = path.resolve(fixedDir, entry);
  const { content, extraction } = extractSite(path.dirname(entryAbs), stage, { entry: path.basename(entryAbs), template });
  const ai = await labelSections(content, { skip: skipAi });
  extraction.aiUsed = ai.used;
  const builds = [];
  let checks = { build: 'fail', accessibility: 'not run', content: 'not run' };
  let last = null;
  let stopReason = null;

  onStep('build');
  prepareSite(siteDir, stage, content);
  try {
    for (let attempt = 1; attempt <= MAX_BUILDS; attempt++) {
      if (attempt > 1) { onStep('build'); writeContent(siteDir, content); }
      const b = buildSite(siteDir);
      builds.push({ attempt, build: b.ok ? 'pass' : 'fail', rawCount: countRaw(content) });
      if (!b.ok) { checks.build = 'fail'; stopReason = `Build failed: ${b.log.split('\n').slice(-4).join(' ').slice(0, 300)}`; break; }
      checks.build = 'pass';
      onStep('check');
      last = await checkSite({ fixedDir, fixedEntry: path.relative(fixedDir, entryAbs), distDir: path.join(siteDir, 'dist'), shot: previewPath, content, linkChanges: extraction.linkChanges });
      checks.accessibility = last.accessibility.pass ? 'pass' : 'fail';
      checks.content = last.content.pass ? 'pass' : 'fail';
      fs.writeFileSync(path.join(jobDir, 'content-check.json'), JSON.stringify({
        attempt, content: { pass: last.content.pass, keptPct: last.content.keptPct, misses: last.content.misses, missedWords: last.content.missedWords },
        accessibility: last.accessibility, behaviour: last.behaviour, offline: last.offline, jsErrors: last.jsErrors,
      }, null, 2));
      builds.at(-1).content = checks.content;
      const { visibility, links, nav, forms } = last.behaviour;
      Object.assign(checks, { visibility: visibility.pass ? 'pass' : 'fail', links: links.pass ? 'pass' : 'fail', activeNav: nav.pass ? 'pass' : 'fail', forms: forms.pass ? 'pass' : 'fail' });
      // hidden text, a dead link or a wrong active link fails the build (no retry: raw blocks cannot fix these)
      const broken = [...visibility.problems, ...links.problems, ...nav.problems, ...forms.problems];
      if (broken.length) { checks.build = 'fail'; stopReason = broken.slice(0, 3).join('; ').slice(0, 300); builds.at(-1).build = 'fail'; break; }
      if (last.content.pass) break;
      if (attempt === MAX_BUILDS) { stopReason = `Content check still failing after ${MAX_BUILDS} builds (${last.content.misses.length} misses, ${last.content.keptPct}% words kept)`; break; }
      // raw fallback: failing sections -> raw blocks; if none can be located (or the word ratio failed alone) all of them
      const f = failingSections(content, last.content.misses);
      const all = attempt >= 2 || (f.idx.length === 0 && !f.footer);
      forceRaw(content, all ? content.sections.map((_, i) => i) : f.idx, f.footer || all);
    }
  } finally {
    unlinkModules(siteDir);
  }

  const rawCount = countRaw(content);
  const react = {
    template,
    sections: extraction.sections,
    rawCount,
    otherContentCount: extraction.otherContentCount,
    aiUsed: extraction.aiUsed,
    dropped: extraction.dropped,
    pagesSkipped: extraction.pagesSkipped,
    formsNeedServer: extraction.formsNeedServer,
    deadLinks: extraction.deadLinks,
    navClicks: last?.behaviour.links.clicks ?? [],
    brandColour: extraction.brand,
    checks,
    builds,
    scoreFixedSite: last?.accessibility.scoreBefore ?? null,
    scoreReact: last?.accessibility.scoreAfter ?? null,
    contentKeptPct: last?.content.keptPct ?? null,
    offline: last?.offline?.pass ?? null,
    stopReason,
    aiNote: ai.used ? `AI labelled ${ai.labelled} sections` : `AI layer skipped (${ai.reason})`,
  };
  fs.mkdirSync(path.join(jobDir, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(jobDir, 'reports', 'extraction.json'), JSON.stringify(extraction, null, 2));
  const ok = checks.build === 'pass' && checks.accessibility === 'pass' && checks.content === 'pass';
  return { react, ok };
}
