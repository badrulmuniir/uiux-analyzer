# python -I reference/evidence-scripts/report.py <evidence dir>   -> reference/evidence-run.md
import json, sys, collections
E = sys.argv[1]
rows = [json.loads(l) for l in open(E + '/results.jsonl', encoding='utf-8')]
first, later = {}, []
for r in rows:
    k = (r['site'], r['template'])
    if k in first: later.append(r)
    else: first[k] = r
kinds = {'upsi-convocation': 'real page (saved by browser)', 'wc-asia-2025': 'public copy', 'wc-kualalumpur': 'public copy', 'wc-johorbahru': 'public copy', 'wc-singapore': 'public copy', 'theme-2021': 'public theme preview', 'demo': 'repo sample', 'sample': 'repo sample'}
sites = list(dict.fromkeys(r['site'] for r in rows))
n = lambda v: 'n/a' if v is None else str(v)
def status(r):
    if not r['error']: return 'ok'
    if r['react'] is None: return 'no React site delivered'
    return 'a check failed'
def table(t):
    out = ['| Site | Kind | Pages (in upload / built) | Before | React site | Problems left | Words kept | Seconds | Result |', '|---|---|---|---|---|---|---|---|---|']
    for s in sites:
        r = first.get((s, t))
        if r: out.append(f"| {s} | {kinds.get(s, 'test fixture')} | {r['pages']} / {r['converted']} | {n(r['before'])} | {n(r['react'])} | {n(r['left'])} | {'n/a' if r['kept'] is None else str(r['kept']) + '%'} | {r['seconds']} | {status(r)} |")
    return '\n'.join(out)
def fails():
    by = collections.OrderedDict()
    for (s, t), r in first.items():
        if r['error']: by.setdefault((s, r['error'][:300]), []).append(t)
    return '\n'.join(f"- **{s}** ({', '.join(ts)}): {e}" for (s, e), ts in by.items())
text = f"""# Evidence run

**This run used no AI fixes (SKIP_FIX=1), so there is no "After fix" score.** Every React site here was built from the original pages. All numbers come from this run.

{len(sites)} sites, each in Sidebar, Floatbar and Big name, with each template's suggested colours and font.

"Words kept" is the content check's share of the original page's words that are on the built page. "n/a" means no number was recorded. "Before" and "React site" are ArcWise's own automated score, not a statement of conformance.

**Timings:** the Sidebar seconds were measured one job at a time (the page copying ran beside some of them). Many Floatbar and Big name runs overlapped, two jobs at once, so their seconds can be higher than a job alone.

## Sidebar

{table('sidebar')}

## Floatbar

{table('floatbar')}

## Big name

{table('bigname')}

## Failures

{fails()}

## Odd cases

- **upsi-convocation:** the page asks for an image on a private network address (`http://10.99.1.23:1017/wp-content/uploads/2026/01/logo_iso.png`). The first Sidebar run failed with a 30 s page-load timeout. The Floatbar and Big name runs built the site but took about 245 s. Repeat runs after the first: {'; '.join(f"{r['template']}: React site {n(r['react'])}, {r['seconds']} s, {status(r)}" for r in later) or 'none'}.
- **wc-asia-2025:** the "Before" score of the same copy differs between runs (89 in two, 82 in one).
- **Public copies are not fully offline:** some links to outside images and files stay in them, so their timings and "Before" scores depend on the network.
- **demo, greenleaf, theme-2021:** the React site reports `page-has-heading-one`. Nothing is added that was not on the page.
- **Every site has one page built.** Other pages in an upload are not converted.

## Sites that could not be copied

- https://malaysia.wordcamp.org/2024/ : the address answers, but the copy did not finish (most likely the 250 s limit).
- https://penang.wordcamp.org/2023/ : redirects to central.wordcamp.org.
- https://bangkok.wordcamp.org/2023/ : the copy failed with no message recorded.

## Exact commands

`wget` is not installed on this PC, so `reference/evidence-scripts/mirror.mjs` copied one page per site (robots.txt obeyed, 1.5 s between requests). The copies and job folders are in `{E}`, outside the repo. The shell had `SKIP_FIX=1`; `run.mjs` also sets `SKIP_FIX=1`, passes `--skip-fix` and empties `ANTHROPIC_API_KEY`.

```bash
E="{E}"
for pair in "wc-asia-2025 https://asia.wordcamp.org/2025/" "wc-malaysia https://malaysia.wordcamp.org/2024/" "wc-kualalumpur https://kualalumpur.wordcamp.org/2019/" "wc-penang https://penang.wordcamp.org/2023/" "wc-johorbahru https://johorbahru.wordcamp.org/2024/" "wc-singapore https://singapore.wordcamp.org/2019/" "wc-bangkok https://bangkok.wordcamp.org/2023/" "theme-2021 https://wp-themes.com/twentytwentyone/"; do
  set -- $pair; timeout 250 node reference/evidence-scripts/mirror.mjs "$E/mirrors" $1 $2 || rm -rf "$E/mirrors/$1"
done
node reference/evidence-scripts/run.mjs "$E" sidebar <site names>
node reference/evidence-scripts/run.mjs "$E" floatbar <site names>
node reference/evidence-scripts/run.mjs "$E" bigname <site names>
python -I reference/evidence-scripts/report.py "$E"
```

Each run is, per site: `node e2e.mjs --workdir <job> --input <job>/upload/<entry> --template=<template> --skip-fix`.

Site names: {' '.join(sites)}
"""
open('reference/evidence-run.md', 'w', encoding='utf-8', newline='\n').write(text)
print('written', len(sites), 'sites', len(rows), 'runs')
