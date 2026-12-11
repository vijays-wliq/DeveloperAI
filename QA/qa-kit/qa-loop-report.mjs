#!/usr/bin/env node
// Self-QA loop report: what the first build scored, what QA found, what AI fixed, what the re-test
// scored, what is left for human QA. Also records the project metrics and defect patterns that
// show the workflow improving across projects.
//
//   node qa-loop-report.mjs --before <initial run-qa .json> --after <re-test run-qa .json>
//        [--fixes fixes.json] [--project <slug>] [--metrics <metrics.json>] [--out <dir>]
//   node qa-loop-report.mjs --aggregate <metrics.json> [<metrics.json> …]
//
// --before   the FIRST run-qa result, before any fix (= first-pass accuracy). Keep it: copy
//            <name>.json to <name>-initial.json before re-running QA.
// --fixes    the fix log written during the loop, one entry per fix:
//            [{ "round": 1, "rule": "spacing.y", "issue": "s6 stat labels 16-36px high",
//               "fix": "divider gap 0 + childSizing", "where": "converter" | "page" | "manual" }]
//            where = converter (figma-ir / emitter: fixes every future project), page (this page
//            only), manual (done by hand). Without it, resolved issues are counted instead.
// --metrics  project metrics file (default <out>/metrics.json). One entry per project + page,
//            replaced on re-run. Hours stay null: fill estimate / actual / manualCorrection from
//            Orbit. Entries hold scores, counts and rule ids only — no page text, no client data.
// --aggregate  several metrics files (one per project) → averages + defect rules recurring across
//            projects (fix those in the converter and record them in references/defect-patterns.md).
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d; };
const pct = (v) => (v == null ? '—' : `${v}%`);
const diff = (a, b) => (a == null || b == null ? '' : `${b - a >= 0 ? '+' : ''}${Math.round((b - a) * 10) / 10}`);

if (argv.includes('--aggregate')) {
  const files = argv.slice(argv.indexOf('--aggregate') + 1).filter((f) => !f.startsWith('--'));
  const rows = files.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  if (!rows.length) { console.error('no metrics entries'); process.exit(1); }
  const avg = (v) => { const x = v.filter((n) => n != null); return x.length ? Math.round(x.reduce((a, n) => a + n, 0) / x.length * 10) / 10 : null; };
  const out = ['# Figma → website workflow — results across projects', '', '| Project | Page | Date | First pass | After AI fixes | Defects found (C/M/m) | AI fixes | Left for human QA | Est. h | Actual h | Manual fix h |', '|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of rows) out.push(`| ${r.project} | ${r.page} | ${r.date.slice(0, 10)} | ${pct(r.firstPass)} | ${pct(r.final)} | ${r.defects.critical}/${r.defects.major}/${r.defects.minor} | ${r.aiFixes} | ${r.remaining.critical}/${r.remaining.major}/${r.remaining.minor} | ${r.hours?.estimate ?? '—'} | ${r.hours?.actual ?? '—'} | ${r.hours?.manualCorrection ?? '—'} |`);
  const timed = rows.filter((r) => r.hours?.estimate && r.hours?.actual);
  out.push('', `Average first pass: **${pct(avg(rows.map((r) => r.firstPass)))}** · after AI fixes: **${pct(avg(rows.map((r) => r.final)))}** · AI fixes per page: ${avg(rows.map((r) => r.aiFixes))}`);
  out.push(timed.length ? `Time vs estimate (${timed.length} page(s) with hours): **${Math.round((1 - timed.reduce((a, r) => a + r.hours.actual, 0) / timed.reduce((a, r) => a + r.hours.estimate, 0)) * 1000) / 10}% saved**` : 'Time saving: fill hours.estimate / hours.actual from Orbit in each metrics file.');
  const rule = {};
  for (const r of rows) for (const [k, n] of Object.entries(r.rules || {})) { const e = (rule[k] ||= { n: 0, projects: new Set() }); e.n += n; e.projects.add(r.project); }
  out.push('', '## Recurring defects (initial runs)', '', 'Rules seen in 2+ projects are converter fixes waiting to happen: fix them once in figma-ir / the emitter and add a row to `references/defect-patterns.md`.', '', '| Rule | Issues | Projects |', '|---|---|---|');
  for (const [k, e] of Object.entries(rule).sort((a, b) => b[1].projects.size - a[1].projects.size || b[1].n - a[1].n).slice(0, 20)) out.push(`| ${k} | ${e.n} | ${e.projects.size}${e.projects.size >= 2 ? ' ⚠' : ''} |`);
  console.log(out.join('\n'));
  process.exit(0);
}

const BEFORE = opt('--before'), AFTER = opt('--after');
if (!BEFORE || !AFTER) { console.error('Usage: node qa-loop-report.mjs --before <initial.json> --after <retest.json> [--fixes fixes.json] [--project slug] | --aggregate <metrics.json>…'); process.exit(1); }
const A = JSON.parse(fs.readFileSync(BEFORE, 'utf8')), Z = JSON.parse(fs.readFileSync(AFTER, 'utf8'));
if (!A.scorecard || !Z.scorecard) { console.error('Both runs need the current run-qa.mjs (scorecard + issues). Re-run QA.'); process.exit(1); }
const FIXES = opt('--fixes') && fs.existsSync(opt('--fixes')) ? JSON.parse(fs.readFileSync(opt('--fixes'), 'utf8')) : null;
// --review review.json: an independent agent's (or person's) look at Figma vs page per section,
// without seeing any score: [{ "section": "s3", "matches": false, "differences": ["…"] }]
const REVIEW = opt('--review') && fs.existsSync(opt('--review')) ? JSON.parse(fs.readFileSync(opt('--review'), 'utf8')) : null;
const OUT = opt('--out', path.dirname(AFTER));
const NAME = Z.name || 'page';
const PROJECT = opt('--project', path.basename(path.resolve(OUT, '..', '..')));

// Same issue in both runs = same breakpoint, section, rule and message with the numbers taken out.
const key = (i) => `${i.bp}|${i.section}|${i.rule}|${i.msg.replace(/-?\d+(\.\d+)?/g, '#')}`;
const kb = new Set(A.issues.map(key)), ka = new Set(Z.issues.map(key));
const resolved = A.issues.filter((i) => !ka.has(key(i)));
const remaining = Z.issues.filter((i) => kb.has(key(i)));
const fresh = Z.issues.filter((i) => !kb.has(key(i)));
const by = (list, f) => list.reduce((m, i) => ((m[f(i)] = (m[f(i)] || 0) + 1), m), {});
const sevLine = (c) => `Critical ${c.critical} · Major ${c.major} · Minor ${c.minor}`;
const aiFixes = FIXES ? FIXES.length : resolved.length;
const fixesBy = FIXES ? by(FIXES, (f) => f.where || 'page') : null;
const rounds = FIXES ? Math.max(1, ...FIXES.map((f) => f.round || 1)) : Number(opt('--rounds', 1));

const md = [`# Self-QA loop — ${NAME}`, '', '```',
  `Initial accuracy:   ${pct(A.scorecard.overall)}   (first pass, ${A.date.slice(0, 16).replace('T', ' ')})`,
  `Issues found:       ${A.counts.critical + A.counts.major + A.counts.minor}`,
  `  ${sevLine(A.counts)}`,
  `AI fixes applied:   ${aiFixes}${fixesBy ? `  (${Object.entries(fixesBy).map(([k, n]) => `${k} ${n}`).join(' · ')})` : '  (issues resolved; no fix log given)'}`,
  `Rounds:             ${rounds}`,
  `Re-test accuracy:   ${pct(Z.scorecard.overall)}   (${diff(A.scorecard.overall, Z.scorecard.overall)} points)`,
  `Resolved ${resolved.length} · remaining ${remaining.length} · new ${fresh.length}`,
  `Left for human QA:  ${sevLine(Z.counts)}`,
  ...(REVIEW ? [`Independent review: ${REVIEW.filter((r) => r.matches).length}/${REVIEW.length} sections match Figma (reviewer saw images only, no scores)`] : []),
  '```', '',
  '## Figma Match Score, before → after', '', '| Area | Initial | Re-test | Change |', '|---|---|---|---|'];
for (const k of ['structure', 'content', 'typography', 'spacing', 'buttons', 'images', 'visual', 'desktop', 'tablet', 'mobile', 'links', 'overall']) md.push(`| ${k[0].toUpperCase() + k.slice(1)} | ${pct(A.scorecard[k])} | ${pct(Z.scorecard[k])} | ${diff(A.scorecard[k], Z.scorecard[k])} |`);
md.push('', `Tablet / mobile source: ${Z.scorecard.sources.tablet}; ${Z.scorecard.sources.mobile}.`, '');
if (FIXES) { md.push('## Fixes applied', '', '| Round | Rule | Issue | Fix | Where |', '|---|---|---|---|---|'); for (const f of FIXES) md.push(`| ${f.round || 1} | ${f.rule || ''} | ${f.issue || ''} | ${f.fix || ''} | ${f.where || 'page'} |`); md.push(''); }
if (REVIEW) {
  md.push('## Independent review (images only, no scores)', '', '| Section | Matches Figma | Differences seen |', '|---|---|---|');
  for (const r of REVIEW) md.push(`| ${r.section} | ${r.matches ? 'yes' : '**no**'} | ${(r.differences || []).join('; ') || '—'} |`);
  md.push('', 'Where the reviewer and the scores disagree, trust neither alone: open the side-by-side image.', '');
}
const left = Z.issues;
md.push('## Remaining for human QA', '');
for (const sev of ['critical', 'major']) { const l = left.filter((i) => i.sev === sev); if (l.length) { md.push(`### ${sev[0].toUpperCase() + sev.slice(1)} (${l.length})`, ''); for (const i of l.slice(0, 40)) md.push(`- [${i.bp}] ${i.section} · ${i.cat} · ${i.msg}${kb.has(key(i)) ? '' : ' **(new since first run)**'}`); md.push(''); } }
const minors = by(left.filter((i) => i.sev === 'minor'), (i) => i.rule);
if (Object.keys(minors).length) md.push(`### Minor (${Object.values(minors).reduce((a, n) => a + n, 0)})`, '', Object.entries(minors).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ×${n}`).join(' · '), '');
md.push('## By rule (initial run)', '', 'These rule ids feed `references/defect-patterns.md`: a rule that keeps coming back across projects gets fixed in the converter.', '', Object.entries(by(A.issues, (i) => i.rule)).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ×${n}`).join(' · '), '');
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, `${NAME}-loop.md`), md.join('\n'));

const MET = opt('--metrics', path.join(OUT, 'metrics.json'));
const metrics = fs.existsSync(MET) ? JSON.parse(fs.readFileSync(MET, 'utf8')) : [];
const old = metrics.find((m) => m.project === PROJECT && m.page === NAME);
const entry = {
  project: PROJECT, page: NAME, date: Z.date, firstPass: A.scorecard.overall, final: Z.scorecard.overall,
  scorecardBefore: A.scorecard, scorecardAfter: Z.scorecard, defects: A.counts, remaining: Z.counts,
  resolved: resolved.length, newIssues: fresh.length, aiFixes, fixesBy, rounds, rules: by(A.issues, (i) => i.rule),
  reviewMatches: REVIEW ? `${REVIEW.filter((r) => r.matches).length}/${REVIEW.length}` : null,
  hours: old?.hours || { estimate: null, actual: null, manualCorrection: null }, orbit: old?.orbit || null,
};
fs.writeFileSync(MET, JSON.stringify([...metrics.filter((m) => m !== old), entry], null, 1));
console.log(md.slice(2, 13).join('\n'));
console.log(`\nreport: ${path.join(OUT, `${NAME}-loop.md`)} · metrics: ${MET} (fill hours from Orbit)`);
