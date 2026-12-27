// Agent 5 (React site): fixed site -> extract -> build -> check (retry content failures as raw blocks, max 3 builds).
import { savedChoice } from '../../shared/design.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { extractSite } from './extract.mjs';
import { labelSections } from './label.mjs';
import { forceRaw, countRaw, hasForm } from './raw.mjs';
import { prepareSite, writeContent, buildSite, unlinkModules } from './build.mjs';
import { checkSite } from './checks.mjs';

const MAX_BUILDS = 3;
const plainOf = (v) => JSON.stringify(v).replace(/<[^>]+>/g, ' ').replace(/\\"/g, '"').toLowerCase();

// Raw fallback re-renders section and footer blocks only. Titles, buttons, nav, brand and forms are rendered
// the same way every time, so a miss there cannot be fixed by another build.
export function diagnose(content, misses) {
  const sections = new Set();
  let footer = false;
  const open = (blocks) => (blocks || []).filter((b) => b.t !== 'raw' && !hasForm(b));
  const failures = misses.map((m) => {
    const needle = m.text.toLowerCase().replace(/\s+/g, ' ');
    // raw blocks re-render what a block holds: they cannot make a link or heading out of plain text
    const holds = (json) => (m.kind === 'link' ? json.includes(m.href) : m.kind === 'heading' ? /"t":"(h|cards)"/.test(json) : true);
    const hit = (blocks) => open(blocks).some((b) => holds(JSON.stringify(b)) && plainOf(b).includes(needle));
    const at = content.sections.map((s, i) => [s, i]).filter(([s]) => hit(s.blocks)).map(([, i]) => i);
    at.forEach((i) => sections.add(i));
    const inFooter = hit(content.footer?.blocks);
    footer ||= inFooter;
    return { kind: m.kind, text: m.text.slice(0, 80), why: m.why, rawCanFix: at.length > 0 || inFooter };
  });
  return { sections: [...sections], footer, fixable: failures.some((f) => f.rawCanFix), failures };
}
const say = (f) => `${f.kind} "${f.text}": ${f.why}`;

/**
 * opts: { fixedDir, entry, jobDir, template='floatbar', look (colours, font), skipAi=false, onStep(name) , previewPath }
 * Returns { react, ok }. react = the "react" block of result.json.
 */
export async function runReact({ fixedDir, entry, jobDir, template: asked, look = {}, skipAi = false, onStep = () => {}, previewPath = null, phonePreviewPath = null }) {
  const { template } = savedChoice({ template: asked }); // an old name is recorded as the new one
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
  let failures = [];

  onStep('build');
  prepareSite(siteDir, stage, content, look);
  try {
    for (let attempt = 1; attempt <= MAX_BUILDS; attempt++) {
      if (attempt > 1) { onStep('build'); writeContent(siteDir, content, look); }
      const b = buildSite(siteDir);
      builds.push({ attempt, build: b.ok ? 'pass' : 'fail', rawCount: countRaw(content) });
      if (!b.ok) { checks.build = 'fail'; stopReason = `Build failed: ${b.log.split('\n').slice(-4).join(' ').slice(0, 300)}`; break; }
      checks.build = 'pass';
      onStep('check');
      last = await checkSite({ fixedDir, fixedEntry: path.relative(fixedDir, entryAbs), distDir: path.join(siteDir, 'dist'), shot: previewPath, phoneShot: phonePreviewPath, content, linkChanges: extraction.linkChanges, headerless: extraction.tableWarnings.length, missingPages: extraction.missingPages });
      checks.accessibility = last.accessibility.pass ? 'pass' : 'fail';
      checks.content = last.content.pass ? 'pass' : 'fail';
      fs.writeFileSync(path.join(jobDir, 'content-check.json'), JSON.stringify({
        attempt, content: { pass: last.content.pass, keptPct: last.content.keptPct, misses: last.content.misses, missedWords: last.content.missedWords },
        accessibility: last.accessibility, behaviour: last.behaviour, offline: last.offline, jsErrors: last.jsErrors,
      }, null, 2));
      builds.at(-1).content = checks.content;
      const d = diagnose(content, last.content.misses);
      failures = d.failures;
      const { visibility, links, nav, forms, markup } = last.behaviour;
      Object.assign(checks, { visibility: visibility.pass ? 'pass' : 'fail', links: links.pass ? 'pass' : 'fail', activeNav: nav.pass ? 'pass' : 'fail', forms: forms.pass ? 'pass' : 'fail', markup: markup.pass ? 'pass' : 'fail' });
      // hidden text, a dead link or a wrong active link fails the build (no retry: raw blocks cannot fix these)
      const broken = [...visibility.problems, ...links.problems, ...nav.problems, ...forms.problems, ...markup.problems];
      if (broken.length) { checks.build = 'fail'; stopReason = broken.slice(0, 3).join('; ').slice(0, 300); builds.at(-1).build = 'fail'; break; }
      if (last.content.pass) break;
      // another build only helps if raw blocks can change at least one failing item
      if (!d.fixable || attempt === MAX_BUILDS) {
        const why = d.fixable ? `still failing after ${MAX_BUILDS} builds` : 'raw fallback cannot fix this';
        stopReason = `Content check failed, ${why}. ${failures.slice(0, 3).map(say).join('; ')}${failures.length > 3 ? ` (and ${failures.length - 3} more)` : ''}`;
        break;
      }
      forceRaw(content, d.sections, d.footer);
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
    missingPages: extraction.missingPages,
    improvements: extraction.improvements,
    tableWarnings: extraction.tableWarnings,
    navClicks: last?.behaviour.links.clicks ?? [],
    brandColour: extraction.brand,
    checks,
    builds,
    scoreFixedSite: last?.accessibility.scoreBefore ?? null,
    scoreReact: last?.accessibility.scoreAfter ?? null,
    contentKeptPct: last?.content.keptPct ?? null,
    offline: last?.offline?.pass ?? null,
    stopReason,
    contentFailures: failures,
    aiNote: ai.used ? `AI labelled ${ai.labelled} sections` : `AI layer skipped (${ai.reason})`,
  };
  fs.mkdirSync(path.join(jobDir, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(jobDir, 'reports', 'extraction.json'), JSON.stringify(extraction, null, 2));
  const ok = checks.build === 'pass' && checks.accessibility === 'pass' && checks.content === 'pass';
  return { react, ok };
}
