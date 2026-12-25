// Rebuild tests/sites/<name>.zip from tests/sites-src/<name>/ (the zips are what test:sites reads).
import fs from 'node:fs';
import path from 'node:path';
import { zipFolder } from '../jobkit.mjs';
const src = path.resolve('tests/sites-src');
for (const d of fs.readdirSync(src, { withFileTypes: true })) {
  if (d.isDirectory()) console.log(zipFolder(path.join(src, d.name), path.resolve('tests/sites', d.name + '.zip')));
}
