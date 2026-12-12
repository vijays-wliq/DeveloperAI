#!/usr/bin/env node
// Builds ONE file for the logged-in console route (WordPress drafts): all in-page checks + the
// iframe harness, optionally with the page's Figma expectations baked in.
//
//   node make-console-qa.mjs --out qa-report/console-qa.js [--expect qa/figma/home.expect.json]
//
// Then, on the draft page in your logged-in browser: DevTools → Console → paste the file → Enter.
// The result table prints after ~1 minute (6 widths); the full result is in window.__irQA.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const find = (f) => [path.join(HERE, f), path.join(HERE, '../browser', f)].find((p) => fs.existsSync(p));
const read = (f) => { const p = find(f); if (!p) throw new Error(`${f} not found next to make-console-qa.mjs`); return fs.readFileSync(p, 'utf8'); };
const OUT = opt('--out', 'console-qa.js');
const EXPECT = opt('--expect');
const widths = (opt('--widths', '1920,1366,1024,768,375,320')).split(',').map(Number);

const parts = [
  '/* console QA bundle — paste into the DevTools console of the (draft) page */',
  `window.__irRespSrc = ${JSON.stringify(read('responsive-qa.js'))};`,
  `window.__irMenuSrc = ${JSON.stringify(read('menu-qa.js'))};`,
  `window.__irScoreSrc = ${JSON.stringify(read('match-score.js'))};`,
  read('semantics.js').replace(/if \(\s*typeof module[\s\S]*$/, ''),
  'window.irSemantics = irSemantics;',
  read('browser-qa.js'),
  `window.__irQA = await irBrowserQA({ widths: ${JSON.stringify(widths)}, expect: ${EXPECT ? fs.readFileSync(EXPECT, 'utf8') : 'null'} });`,
];
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
fs.writeFileSync(OUT, parts.join('\n\n') + '\n');
console.log(`written ${OUT} (${Math.round(fs.statSync(OUT).size / 1024)} KB)${EXPECT ? ' with ' + EXPECT : ''}`);
