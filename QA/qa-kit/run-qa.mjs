#!/usr/bin/env node
// Figma QA runner — the self-QA step of the build → QA → fix → re-test loop. One command, headless:
// measured Figma comparison, visual comparison, responsive checks at 6 widths, broken links and basic
// accessibility. Writes a Figma Match Score (structure, content, typography, spacing, buttons,
// images, visual, desktop, tablet, mobile, overall) and every issue with a severity
// (critical / major / minor) and a rule id. Compare two runs with qa-loop-report.mjs.
// No npm install: drives the Chrome / Edge already on the machine over the DevTools protocol
// (Node 22+ built-in WebSocket).
//
//   node qa/run-qa.mjs --url <page url> --expect qa/figma/home.expect.json [options]
//
// Options
//   --url <url>            page to check (local HTML server, staging WordPress page, …)
//   --expect <file>        Figma expectations from figma-ir.mjs. Repeat it for tablet / mobile
//                          frames: each file is scored at its own frame width.
//   --widths <list>        responsive check widths (default 1920,1366,1024,768,375,320)
//   --name <slug>          report name (default: last part of the URL path, or "page")
//   --out <dir>            report folder (default qa-report)
//   --min <n>              page score gate (default 90)
//   --min-section <n>      per-section score gate (default 85)
//   --baseline <n>         Elementor stage: score of the same page's HTML build. Fails when this
//                          build is more than 2 points below it.
//   --figma-image <file>   Figma render of the same frame (JPG/PNG at 1x, e.g. Figma "Export" or
//                          GET /v1/images?format=jpg&scale=1). Adds the VISUAL check: page vs
//                          Figma, block by block, per section — catches wrong photos, missing
//                          overlays, wrong colours, too-bright backgrounds that the measured
//                          check cannot see. Repeat in the same order as --expect.
//   --min-visual <n>       visual gate per section, % of blocks that match (default 85)
//   --chrome <path>        browser executable (default: Chrome, then Edge, or $CHROME_PATH)
//   --no-shots             skip full-page screenshots
//   --no-links             skip requesting http(s) links (placeholder / anchor / mailto checks still run)
//
// Writes <out>/<name>.md (human report), <name>.json (raw results) and <name>-<width>.jpg.
// Exit code: 0 all gates pass · 1 a gate failed · 2 the run itself failed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const all = (f) => argv.flatMap((a, i) => (a === f ? [argv[i + 1]] : []));
const opt = (f, d) => all(f)[0] ?? d;
const has = (f) => argv.includes(f);

const URL_ = opt('--url');
if (!URL_) { console.error('Usage: node run-qa.mjs --url <page url> [--expect <file>]… [--widths 1920,1366,1024,768,375,320]'); process.exit(2); }
const EXPECTS = all('--expect').map((f) => ({ file: f, data: JSON.parse(fs.readFileSync(f, 'utf8')) }));
const WIDTHS = opt('--widths', '1920,1366,1024,768,375,320').split(',').map(Number).filter(Boolean);
const NAME = opt('--name', (new URL(URL_).pathname.split('/').filter(Boolean).pop() || 'page').replace(/\.html?$/, '').replace(/[^\w-]+/g, '-') || 'page');
const OUT = opt('--out', 'qa-report');
const MIN = Number(opt('--min', 90));
const MIN_SECTION = Number(opt('--min-section', 85));
const BASELINE = opt('--baseline') != null ? Number(opt('--baseline')) : null;
const SHOTS = !has('--no-shots');
const FIGMA_IMAGES = all('--figma-image');
const MIN_VISUAL = Number(opt('--min-visual', 85));

// Visual check, run inside the browser (canvas, no npm). Both images are scaled to 1/4; each
// section band is cut into 8×8 blocks (= 32×32 design px); a block matches when its mean colour
// is within 22/255 of Figma's AND its contrast pattern (luma std-dev) is within 18. Score = % of
// matching blocks. Returns per-section scores + a heat-map (red = differs) of the page.
const VISUAL_JS = (figB64, figType, pageB64, sections, W) => `(async () => {
  const load = (src) => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = src; });
  const fig = await load('data:${figType};base64,${figB64}'), pg = await load('data:image/jpeg;base64,${pageB64}');
  const S = 4, w = Math.round(${W} / S);
  const draw = (img) => { const c = document.createElement('canvas'); c.width = w; c.height = Math.round(img.height * w / img.width); const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height); return { c, d: x.getImageData(0, 0, c.width, c.height).data, h: c.height }; };
  const F = draw(fig), P = draw(pg);
  const heat = document.createElement('canvas'); heat.width = w; heat.height = P.h; const hx = heat.getContext('2d'); hx.drawImage(P.c, 0, 0); hx.fillStyle = 'rgba(255,0,0,0.45)';
  const stats = (D, x0, y0, H) => { let r = 0, g = 0, b = 0, l = [], n = 0; for (let y = y0; y < y0 + 8 && y < H; y++) for (let x = x0; x < x0 + 8 && x < w; x++) { const i = (y * w + x) * 4; r += D[i]; g += D[i + 1]; b += D[i + 2]; l.push(0.299 * D[i] + 0.587 * D[i + 1] + 0.114 * D[i + 2]); n++; } const m = l.reduce((a, v) => a + v, 0) / n; return { r: r / n, g: g / n, b: b / n, sd: Math.sqrt(l.reduce((a, v) => a + (v - m) ** 2, 0) / n) }; };
  const out = [];
  for (const s of ${JSON.stringify(sections)}) {
    const fy = Math.round(s.y / S), py = Math.round((s.y + (s.shift || 0)) / S), h = Math.round(s.h / S);
    let ok = 0, all = 0;
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
      if (fy + y >= F.h || py + y >= P.h) continue;
      const a = stats(F.d, x, fy + y, F.h), b = stats(P.d, x, py + y, P.h);
      const dc = (Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b)) / 3, ds = Math.abs(a.sd - b.sd);
      all++; if (dc <= 22 && ds <= 18) ok++; else hx.fillRect(x, py + y, 8, 8);
    }
    out.push({ id: s.id, name: s.name, visual: all ? Math.round(ok / all * 1000) / 10 : null });
  }
  return { sections: out, heat: heat.toDataURL('image/jpeg', 0.7) };
})()`;

const SCORE_JS = fs.readFileSync(path.join(HERE, fs.existsSync(path.join(HERE, 'match-score.js')) ? '' : '../browser', 'match-score.js'), 'utf8');
const A11Y_JS = fs.readFileSync(path.join(HERE, fs.existsSync(path.join(HERE, 'a11y-links.js')) ? '' : '../browser', 'a11y-links.js'), 'utf8');
const RESP_JS = fs.readFileSync(path.join(HERE, fs.existsSync(path.join(HERE, 'responsive-qa.js')) ? '' : '../browser', 'responsive-qa.js'), 'utf8');
const optJs = (f) => { const p = path.join(HERE, fs.existsSync(path.join(HERE, f)) ? '' : '../browser', f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
// Menu QA (toggle visible + readable, opens, items readable, closes, no sideways scroll; desktop
// dropdown on a real hover) and semantics (header/footer templates, links that are links,
// tel/mailto, no faked language switcher). Optional files: skipped with a note when missing.
const MENU_JS = optJs('menu-qa.js');
const SEM_JS = optJs('semantics.js');

// ---- browser -------------------------------------------------------------------------------
function findBrowser() {
  const c = [opt('--chrome'), process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  const hit = c.find((p) => p && fs.existsSync(p));
  if (!hit) throw new Error('No Chrome / Edge found. Pass --chrome <path> or set CHROME_PATH.');
  return hit;
}

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'figma-qa-'));
  const proc = spawn(findBrowser(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((res, rej) => {
    let buf = '';
    const t = setTimeout(() => rej(new Error('Browser did not start')), 20000);
    proc.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(t); res(m[1]); } });
    proc.on('exit', (code) => rej(new Error('Browser exited with code ' + code)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const wait = new Map(); const listeners = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) { const { res, rej } = wait.get(m.id); wait.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    else if (m.method) for (const l of listeners) l(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; wait.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const close = () => { try { ws.close(); } catch {} proc.kill(); setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 1500); };
  return { send, listeners, close };
}

async function openPage(b, width, height) {
  const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => b.send(m, p, sessionId);
  await s('Page.enable'); await s('Runtime.enable');
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  if (width < 1025) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const loaded = new Promise((r) => { const l = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') { b.listeners.splice(b.listeners.indexOf(l), 1); r(); } }; b.listeners.push(l); });
  await s('Page.navigate', { url: URL_ });
  await Promise.race([loaded, new Promise((r) => setTimeout(r, 45000))]);
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async (file) => {
    const m = await s('Page.getLayoutMetrics');
    const h = Math.min(Math.ceil(m.cssContentSize?.height || m.contentSize.height), 16000);
    const { data } = await s('Page.captureScreenshot', { format: 'jpeg', quality: 70, captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: h, scale: 1 } });
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
  };
  const close = () => b.send('Target.closeTarget', { targetId });
  // Real mouse hover (desktop dropdowns open on :hover / mouseenter, which a JS event does not trigger).
  const hover = async (x, y) => { await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 }); await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await new Promise((r) => setTimeout(r, 700)); };
  return { evaluate, shot, close, hover };
}

// Put the page in a measurable state: lazy images loaded, entrance animations finished,
// transitions off, sliders paused on their first slide, back at the top, fonts ready.
const SETTLE = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(800);
  for (let y = 0; y < document.documentElement.scrollHeight; y += Math.round(innerHeight * 0.8)) { scrollTo(0, y); await sleep(90); }
  try { window.ScrollTrigger && ScrollTrigger.getAll().forEach((t) => { t.animation && t.animation.progress(1); }); } catch (e) {}
  try { window.gsap && gsap.globalTimeline.getChildren(true, true, false).forEach((a) => a.progress(1)); } catch (e) {}
  document.querySelectorAll('.elementor-invisible').forEach((e) => e.classList.remove('elementor-invisible'));
  // Lazy images / lazy backgrounds are skipped by a full-page capture: force them in and decode.
  document.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; if (i.dataset.src && !i.src) i.src = i.dataset.src; if (i.dataset.srcset && !i.srcset) i.srcset = i.dataset.srcset; });
  document.querySelectorAll('.e-lazyload, [data-e-bg-lazyload], .lazyload, .lazy').forEach((e) => { e.classList.add('e-lazyloaded', 'lazyloaded'); e.classList.remove('e-lazyload'); });
  document.querySelectorAll('.e-con, .elementor-section, .elementor-column').forEach((e) => e.classList.add('e-lazyloaded'));
  const bgUrls = new Set();
  document.querySelectorAll('*').forEach((e) => { const m = /url\\(["']?([^"')]+)/.exec(getComputedStyle(e).backgroundImage); if (m) bgUrls.add(m[1]); });
  await Promise.all([...bgUrls].map((u) => new Promise((r) => { const im = new Image(); im.onload = im.onerror = r; im.src = u; setTimeout(r, 8000); })));
  await Promise.all([...document.images].map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 8000); })).then(() => i.decode && i.decode().catch(() => {}))));
  const st = document.createElement('style');
  st.textContent = '*,*::before,*::after{transition:none!important;animation-play-state:paused!important;caret-color:transparent!important}';
  document.head.appendChild(st);
  document.querySelectorAll('.swiper, .swiper-container').forEach((el) => { const sw = el.swiper; if (sw) { try { sw.autoplay && sw.autoplay.stop(); sw.update(); sw.params.loop ? sw.slideToLoop(0, 0) : sw.slideTo(0, 0); } catch (e) {} } });
  try { window.jQuery && jQuery.fn.slick && jQuery('.slick-initialized').each(function () { jQuery(this).slick('slickPause').slick('slickGoTo', 0, true); }); } catch (e) {}
  scrollTo(0, 0);
  await document.fonts.ready;
  await Promise.all([...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 5000); })));
  await sleep(500);
})()`;

// ---- run -----------------------------------------------------------------------------------
const SEVERE = /^(outside viewport|text overflow|collapsed image|overlay)/;
const run = { url: URL_, name: NAME, date: new Date().toISOString(), gates: { min: MIN, minSection: MIN_SECTION, baseline: BASELINE }, figma: [], responsive: [], menu: [], semantics: null };
fs.mkdirSync(OUT, { recursive: true });
const b = await launch();
try {
  for (const [ei, e] of EXPECTS.entries()) {
    const w = e.data.width;
    const p = await openPage(b, w, 1080);
    await p.evaluate(SETTLE);
    await p.evaluate(SCORE_JS + `;window.__irExpect = ${JSON.stringify(e.data)};0`);
    const r = await p.evaluate('window.__irScore({ top: 1000 })');
    const entry = { expect: e.file, frame: e.data.frame, width: w, score: r.score, categories: r.categories, counts: r.counts, pageHeight: r.pageHeight, sections: r.sections, issues: r.issues };
    run.figma.push(entry);
    const shotFile = path.join(OUT, `${NAME}-figma-${w}.jpg`);
    if (SHOTS || FIGMA_IMAGES[ei]) await p.shot(shotFile);
    await p.close();
    if (FIGMA_IMAGES[ei]) {
      const figFile = FIGMA_IMAGES[ei];
      const figType = /\.png$/i.test(figFile) ? 'image/png' : 'image/jpeg';
      const secs = e.data.sections.map((s) => ({ id: s.id, name: s.name, y: s.y, h: s.h, shift: r.sections.find((x) => x.id === s.id)?.anchorShift || 0 }));
      const v = await openPage(b, 800, 600);
      const res = await v.evaluate(VISUAL_JS(fs.readFileSync(figFile).toString('base64'), figType, fs.readFileSync(shotFile).toString('base64'), secs, w));
      await v.close();
      for (const s of entry.sections) s.visual = res.sections.find((x) => x.id === s.id)?.visual ?? null;
      entry.visual = Math.round(res.sections.reduce((a, s) => a + (s.visual ?? 0), 0) / res.sections.length * 10) / 10;
      fs.writeFileSync(path.join(OUT, `${NAME}-visual-${w}.jpg`), Buffer.from(res.heat.split(',')[1], 'base64'));
    }
    console.log(`Figma ${w}px: measured ${r.score}%${entry.visual != null ? ` · visual ${entry.visual}%` : ''}  ` + r.sections.map((s) => `${s.id} ${s.score}${s.visual != null ? '/' + s.visual : ''}`).join(' · '));
  }
  for (const w of WIDTHS) {
    const p = await openPage(b, w, w < 768 ? 812 : w <= 1024 ? 1024 : 900);
    await p.evaluate(SETTLE);
    const r = await p.evaluate(RESP_JS);
    if (w === Math.max(...WIDTHS)) run.audit = await p.evaluate(A11Y_JS);
    if (w === Math.max(...WIDTHS) && SEM_JS) run.semantics = await p.evaluate(SEM_JS + ';(async () => { let html = null; try { html = await (await fetch(location.href, { credentials: "include" })).text(); } catch (e) {} return irSemantics(document, { expectTemplates: !!document.querySelector("[data-elementor-type]"), html }); })()');
    if (MENU_JS) {
      await p.evaluate(MENU_JS + ';0');
      const m = { width: w, find: await p.evaluate('window.__irMenu.find()') };
      if (m.find.mode === 'toggle') { m.open = await p.evaluate('window.__irMenu.open()'); m.close = await p.evaluate('window.__irMenu.close()'); }
      else if (m.find.mode === 'inline') { const t = await p.evaluate('window.__irMenu.hoverTarget()'); if (t) { await p.hover(t.x, t.y); m.hover = { ...t, ...(await p.evaluate('window.__irMenu.dropdown()')) }; } }
      run.menu.push(m);
    }
    const flat = Object.entries(r.issues).flatMap(([s, list]) => list.map((m) => ({ section: s, msg: m, severe: SEVERE.test(m) })));
    run.responsive.push({ width: w, overflowX: r.pageOverflowX, height: r.height, sections: r.heights, issues: flat });
    if (SHOTS) await p.shot(path.join(OUT, `${NAME}-${w}.jpg`));
    await p.close();
    const mm = run.menu.find((x) => x.width === w);
    console.log(`Responsive ${w}px: overflow ${r.pageOverflowX}px · ${flat.filter((i) => i.severe).length} severe · ${flat.filter((i) => !i.severe).length} warnings${mm ? ` · menu ${mm.find.mode}${mm.open ? (mm.open.opened ? ' opens' : ' DOES NOT OPEN') : ''}${mm.hover ? (!mm.hover.opened ? ' · dropdown NOT shown' : (mm.hover.broken?.length || mm.hover.unreadable?.length || mm.hover.unstyled?.length) ? ' · dropdown DEFECTS' : ' · dropdown ok') : ''}` : ''}`);
  }
} catch (err) {
  b.close(); console.error('QA run failed:', err.message); process.exit(2);
}
b.close();

// ---- links (requested from Node: no CORS limits) ------------------------------------------------
const HOST = new URL(URL_).host;
if (run.audit && !has('--no-links')) {
  const http = [...new Set(run.audit.links.filter((l) => l.kind === 'http').map((l) => l.href.split('#')[0]))].slice(0, 120);
  const status = {};
  const get = async (u, method) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), 10000); try { const r = await fetch(u, { method, redirect: 'follow', signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (link check)' } }); return r.status; } finally { clearTimeout(t); } };
  const queue = [...http];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let u; (u = queue.shift());) { try { let st = await get(u, 'HEAD'); if ([403, 405, 501].includes(st)) st = await get(u, 'GET'); status[u] = st; } catch (e) { status[u] = 0; } } }));
  for (const l of run.audit.links) if (l.kind === 'http') l.status = status[l.href.split('#')[0]];
}

// ---- issues with severity + Figma Match Score -----------------------------------------------------
const bpOf = (w) => (w >= 1025 ? 'desktop' : w >= 768 ? 'tablet' : 'mobile');
const issues = [];
const RESP_RULES = [[/^outside viewport/, 'major', 'responsive.outside-viewport'], [/^text overflow/, 'major', 'responsive.text-overflow'], [/^collapsed image/, 'critical', 'responsive.collapsed-image'], [/^overlay layer escapes/, 'major', 'responsive.overlay-escape'], [/^button text wraps/, 'minor', 'responsive.button-wrap'], [/^small text/, 'minor', 'responsive.small-text'], [/^tap target/, 'minor', 'responsive.tap-target']];
for (const f of run.figma) {
  const bp = `${bpOf(f.width)} ${f.width}`;
  for (const i of f.issues || []) issues.push({ sev: i.sev || 'major', cat: i.cat || 'figma', rule: i.rule || 'figma.other', bp, section: i.section, msg: `${i.k} "${String(i.t || '').slice(0, 40)}" — ${i.issue}` });
  for (const s of f.sections) if (s.visual != null && s.visual < MIN_VISUAL) issues.push({ sev: s.visual < 60 ? 'critical' : 'major', cat: 'visual', rule: 'visual.section', bp, section: s.id, msg: `${s.name} looks different from Figma: visual ${s.visual}% (heat-map ${NAME}-visual-${f.width}.jpg)` });
}
for (const r of run.responsive) {
  const bp = `${bpOf(r.width)} ${r.width}`;
  if (r.overflowX > 0) issues.push({ sev: 'critical', cat: 'responsive', rule: 'responsive.horizontal-scroll', bp, section: 'page', msg: `page scrolls sideways by ${r.overflowX}px` });
  for (const i of r.issues) { const m = RESP_RULES.find(([re]) => re.test(i.msg)) || [null, i.severe ? 'major' : 'minor', 'responsive.other']; issues.push({ sev: m[1], cat: 'responsive', rule: m[2], bp, section: i.section, msg: i.msg }); }
}
if (run.audit) {
  const bp = `desktop ${Math.max(...WIDTHS)}`;
  for (const a of run.audit.a11y) issues.push({ sev: a.sev, cat: 'accessibility', rule: a.rule, bp, section: a.section, msg: a.msg });
  for (const l of run.audit.links) {
    const at = `"${l.text || '(no text)'}" → ${l.href.slice(0, 80)}`;
    if (l.kind === 'placeholder') issues.push({ sev: 'major', cat: 'links', rule: 'links.placeholder', bp, section: l.section, msg: `placeholder link ${at}` });
    else if (l.kind === 'anchor-missing') issues.push({ sev: 'minor', cat: 'links', rule: 'links.anchor-missing', bp, section: l.section, msg: `anchor target missing ${at}` });
    else if (/-bad$/.test(l.kind)) issues.push({ sev: 'major', cat: 'links', rule: `links.${l.kind}`, bp, section: l.section, msg: `malformed ${l.kind.replace('-bad', '')} link ${at}` });
    else if (l.kind === 'http' && l.status != null) {
      const internal = (() => { try { return new URL(l.href).host === HOST; } catch { return false; } })();
      if (l.status === 0) issues.push({ sev: 'major', cat: 'links', rule: 'links.unreachable', bp, section: l.section, msg: `no response ${at}` });
      else if ([401, 403, 429, 999].includes(l.status)) issues.push({ sev: 'minor', cat: 'links', rule: 'links.blocked-check', bp, section: l.section, msg: `site refused the automated check (${l.status}) — open by hand ${at}` });
      else if (l.status >= 400) issues.push({ sev: internal ? 'critical' : 'major', cat: 'links', rule: internal ? 'links.broken-internal' : 'links.broken-external', bp, section: l.section, msg: `${l.status} ${at}` });
    }
  }
}
for (const m of run.menu) {
  const bp = `${bpOf(m.width)} ${m.width}`;
  const add = (sev, rule, msg) => issues.push({ sev, cat: 'menu', rule, bp, section: 'header', msg });
  const f = m.find;
  if (m.width < 1025 && f.mode === 'none') add('critical', 'menu.missing', 'no menu and no menu toggle in the header');
  if (f.mode === 'toggle') {
    if (!f.toggle.inViewport) add('critical', 'menu.toggle-offscreen', `menu toggle is outside the screen (x ${f.toggle.x})`);
    if (f.toggle.contrast != null && f.toggle.contrast < 3) add('critical', 'menu.toggle-contrast', `menu toggle hard to see: contrast ${f.toggle.contrast}:1 on its background`);
    if (!f.toggle.named) add('minor', 'menu.toggle-name', 'menu toggle has no accessible name (aria-label)');
    if (m.open && !m.open.opened) add('critical', 'menu.does-not-open', 'menu toggle does not open the menu');
    if (m.open?.unreadable?.length) add('critical', 'menu.items-unreadable', `menu items unreadable on their background (< 3:1): ${m.open.unreadable.slice(0, 4).join(', ')}`);
    if (m.open?.covered?.length) add('major', 'menu.items-covered', `open menu items are covered by: ${m.open.covered.join(', ')}`);
    if (m.open?.overflowX > 0) add('critical', 'menu.open-sideways-scroll', `the open menu makes the page scroll sideways by ${m.open.overflowX}px`);
    if (m.open?.opened && m.width < 768 && m.open.panel && !m.open.panel.fullWidth) add('minor', 'menu.panel-width', `mobile menu panel is ${m.open.panel.w}px wide (not full width)`);
    if (m.close && !m.close.closed) add('major', 'menu.does-not-close', 'menu stays open after Escape / toggle');
  }
  if (m.hover) {
    if (!m.hover.opened) add('major', 'menu.dropdown-missing', `hovering "${m.hover.label}" shows no sub-menu`);
    if (m.hover.unreadable?.length) add('critical', 'menu.dropdown-unreadable', `sub-menu items unreadable (< 3:1): ${m.hover.unreadable.slice(0, 4).join(', ')}`);
    if (m.hover.broken?.length) add('critical', 'menu.dropdown-row-broken', `sub-menu rows broken (icon not on the text line): ${m.hover.broken.slice(0, 4).join(', ')}`);
    if (m.hover.unstyled?.length) add('major', 'menu.dropdown-unstyled', `sub-menu links in the theme default link colour: ${m.hover.unstyled.slice(0, 4).join(', ')}`);
    if (m.hover.outside) add('major', 'menu.dropdown-outside', `${m.hover.outside} sub-menu link(s) outside the screen`);
  }
}
if (run.semantics) {
  const bp = `desktop ${Math.max(...WIDTHS)}`;
  for (const i of run.semantics.issues) issues.push({ sev: i.sev, cat: 'semantics', rule: 'semantics.' + i.issue.replace(/[^a-z]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40), bp, section: i.where, msg: `${i.issue}${i.detail ? ': ' + i.detail : ''}` });
}
const SEV = { critical: 0, major: 1, minor: 2 };
issues.sort((a, b) => SEV[a.sev] - SEV[b.sev]);
const counts = { critical: 0, major: 0, minor: 0 };
for (const i of issues) counts[i.sev]++;
const avg = (v) => { const x = v.filter((n) => n != null); return x.length ? Math.round(x.reduce((a, n) => a + n, 0) / x.length * 10) / 10 : null; };
// Breakpoint without its own Figma frame: health from the responsive checks = % of sections with
// no severe issue, −20 when the page scrolls sideways, −0.5 per warning (at most −10).
const health = (r) => {
  const secs = String(r.sections).split(' ').filter((x) => x && !/:([01])$/.test(x)).map((x) => x.split(':')[0]);
  const bad = new Set(r.issues.filter((i) => i.severe).map((i) => i.section));
  const clean = secs.length ? secs.filter((s) => !bad.has(s)).length / secs.length * 100 : 100;
  return Math.round(Math.max(0, clean - (r.overflowX > 0 ? 20 : 0) - Math.min(10, r.issues.filter((i) => !i.severe).length * 0.5)) * 10) / 10;
};
const bpScore = (bp) => {
  const fr = run.figma.filter((f) => bpOf(f.width) === bp);
  if (fr.length) return { score: avg(fr.map((f) => (f.visual != null ? (f.score + f.visual) / 2 : f.score))), source: `Figma ${fr.map((f) => f.width).join('/')}px frame (measured${fr.some((f) => f.visual != null) ? ' + visual' : ''})` };
  const rr = run.responsive.filter((r) => bpOf(r.width) === bp);
  return rr.length ? { score: avg(rr.map(health)), source: `responsive checks at ${rr.map((r) => r.width).join('/')}px — no ${bp} Figma frame` } : { score: null, source: 'not run' };
};
const main = run.figma.find((f) => bpOf(f.width) === 'desktop') || run.figma[0];
const card = { ...(main?.categories || {}), visual: main?.visual ?? null };
const B = { desktop: bpScore('desktop'), tablet: bpScore('tablet'), mobile: bpScore('mobile') };
const W8 = { desktop: 0.5, tablet: 0.25, mobile: 0.25 };
const have = Object.keys(B).filter((k) => B[k].score != null);
const overall = have.length ? Math.round(have.reduce((a, k) => a + B[k].score * W8[k], 0) / have.reduce((a, k) => a + W8[k], 0) * 10) / 10 : null;
const lk = run.audit?.links || [];
const judged = lk.filter((l) => l.kind !== 'http' || (l.status != null && ![401, 403, 429, 999].includes(l.status)));
const goodLink = (l) => ['anchor-ok', 'mailto', 'tel'].includes(l.kind) || (l.kind === 'http' && l.status > 0 && l.status < 400);
run.scorecard = { ...card, desktop: B.desktop.score, tablet: B.tablet.score, mobile: B.mobile.score, links: judged.length ? Math.round(judged.filter(goodLink).length / judged.length * 1000) / 10 : null, overall, sources: { desktop: B.desktop.source, tablet: B.tablet.source, mobile: B.mobile.source } };
run.counts = counts;
run.issues = issues;

// ---- gates + report --------------------------------------------------------------------------
const fails = [];
for (const f of run.figma) {
  if (f.score < MIN) fails.push(`Figma ${f.width}px score ${f.score}% < ${MIN}%`);
  for (const s of f.sections) if (s.score != null && s.score < MIN_SECTION) fails.push(`Figma ${f.width}px section ${s.id} (${s.name}) ${s.score}% < ${MIN_SECTION}%`);
  for (const s of f.sections) if (s.visual != null && s.visual < MIN_VISUAL) fails.push(`Figma ${f.width}px section ${s.id} (${s.name}) looks different: visual ${s.visual}% < ${MIN_VISUAL}% (see the red blocks in ${NAME}-visual-${f.width}.jpg)`);
  if (BASELINE != null && f.score < BASELINE - 2) fails.push(`Figma ${f.width}px score ${f.score}% is more than 2 points below the HTML build (${BASELINE}%)`);
}
for (const r of run.responsive) {
  if (r.overflowX > 0) fails.push(`${r.width}px: page scrolls sideways by ${r.overflowX}px`);
  for (const i of r.issues.filter((x) => x.severe)) fails.push(`${r.width}px ${i.section}: ${i.msg}`);
}
for (const i of issues.filter((x) => x.rule === 'links.broken-internal')) fails.push(`broken internal link: ${i.msg}`);
for (const i of issues.filter((x) => (x.cat === 'menu' || x.cat === 'semantics') && x.sev === 'critical')) fails.push(`${i.bp} ${i.cat}: ${i.msg}`);
run.pass = fails.length === 0; run.fails = fails;

const md = [];
md.push(`# QA report — ${NAME}`, '', `- URL: ${URL_}`, `- Run: ${run.date}`, `- Result: **${run.pass ? 'PASS' : 'FAIL'}**`, '');
const pct = (v) => (v == null ? '—' : `${v}%`);
const sc = run.scorecard;
md.push('## Figma Match Score', '', '| Area | Score | Based on |', '|---|---|---|',
  `| Structure | ${pct(sc.structure)} | Figma elements present on the page |`,
  `| Content | ${pct(sc.content)} | page text = Figma text |`,
  `| Typography | ${pct(sc.typography)} | size, weight, line height, family, colour |`,
  `| Spacing | ${pct(sc.spacing)} | position and box of every text / button |`,
  `| Buttons | ${pct(sc.buttons)} | button box and colours |`,
  `| Images | ${pct(sc.images)} | image sizes |`,
  `| Visual | ${pct(sc.visual)} | screenshot vs Figma render, block by block |`,
  `| Desktop | ${pct(sc.desktop)} | ${sc.sources.desktop} |`,
  `| Tablet | ${pct(sc.tablet)} | ${sc.sources.tablet} |`,
  `| Mobile | ${pct(sc.mobile)} | ${sc.sources.mobile} |`,
  `| Links | ${pct(sc.links)} | links that work (refused checks excluded) |`,
  `| **Overall** | **${pct(sc.overall)}** | desktop 50% · tablet 25% · mobile 25% |`, '');
md.push('## Issues by severity', '', `Critical: **${counts.critical}** · Major: **${counts.major}** · Minor: **${counts.minor}**`, '',
  'Critical = broken for the user (missing heading / button / large image, sideways scroll, collapsed image, broken internal link, section under 60% visual). Major = clearly different from Figma, or a real defect. Minor = within twice the tolerance, small text, tap targets, accessibility warnings.', '');
for (const sev of ['critical', 'major']) {
  const list = issues.filter((i) => i.sev === sev);
  if (!list.length) continue;
  md.push(`### ${sev[0].toUpperCase() + sev.slice(1)} (${list.length})`, '');
  for (const i of list.slice(0, 60)) md.push(`- [${i.bp}] ${i.section} · ${i.cat} · ${i.msg}`);
  if (list.length > 60) md.push(`- … ${list.length - 60} more in ${NAME}.json`);
  md.push('');
}
{
  const list = issues.filter((i) => i.sev === 'minor');
  if (list.length) { const by = {}; for (const i of list) by[i.rule] = (by[i.rule] || 0) + 1; md.push(`### Minor (${list.length})`, '', Object.entries(by).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ×${n}`).join(' · '), ''); }
}
if (run.figma.length) {
  md.push('## Figma match', '', `Gate: page ≥ ${MIN}%, every section ≥ ${MIN_SECTION}%${BASELINE != null ? `, not more than 2 points below the HTML build (${BASELINE}%)` : ''}.`, '');
  for (const f of run.figma) {
    md.push(`### ${f.width}px — measured ${f.score}%${f.visual != null ? ` · visual ${f.visual}%` : ''}`, '');
    if (f.visual != null) md.push(`Visual = % of 32×32px blocks whose colour and contrast match the Figma render (wrong photo, missing overlay, wrong background all show here). Heat-map: \`${NAME}-visual-${f.width}.jpg\` (red = differs).`, '');
    md.push('| Section | Measured | Visual | Found | Position shift |', '|---|---|---|---|---|');
    for (const s of f.sections) md.push(`| ${s.id} ${s.name} | ${s.score ?? '—'}${s.score != null && s.score < MIN_SECTION ? ' ⚠' : ''} | ${s.visual ?? '—'}${s.visual != null && s.visual < MIN_VISUAL ? ' ⚠' : ''} | ${s.found}/${s.total} | ${s.anchorShift}px |`);
    md.push('', 'Worst differences (fix these first):', '');
    for (const i of (f.issues || []).slice(0, 25)) md.push(`- ${i.section} · ${i.k} "${String(i.t || '').slice(0, 40)}" — ${i.issue}`);
    md.push('', `Page height: ${f.pageHeight}`);
    md.push('');
  }
} else md.push('## Figma match', '', 'Not run: no `--expect` file given.', '');
md.push('## Responsive', '', 'Gate: no sideways scroll; no element outside the viewport, clipped nowrap text, collapsed image or escaping overlay. Small text, small tap targets and wrapping buttons are warnings to review.', '', '| Width | Sideways scroll | Severe | Warnings | Page height |', '|---|---|---|---|---|');
for (const r of run.responsive) md.push(`| ${r.width} | ${r.overflowX}px | ${r.issues.filter((i) => i.severe).length} | ${r.issues.filter((i) => !i.severe).length} | ${r.height}px |`);
md.push('');
for (const r of run.responsive) if (r.issues.length) { md.push(`### ${r.width}px`, ''); for (const i of r.issues) md.push(`- ${i.severe ? '**severe**' : 'warning'} · ${i.section}: ${i.msg}`); md.push(''); }
if (run.menu.length) {
  md.push('## Menu', '', 'Gate: at tablet/mobile a visible, readable toggle that opens a readable menu and closes again, without sideways scroll; at desktop the first top item with a sub-menu opens it on a real hover with readable items.', '', '| Width | Mode | Toggle | Opens | Items readable | Closes | Desktop dropdown |', '|---|---|---|---|---|---|---|');
  for (const m of run.menu) {
    const t = m.find.toggle ? (m.find.toggle.inViewport ? 'on screen' : 'OFF SCREEN') + (m.find.toggle.contrast != null ? ` · ${m.find.toggle.contrast}:1` : '') : '—';
    const o = m.open ? (m.open.opened ? 'yes' : '**no**') : '—';
    const rd = m.open ? (m.open.unreadable?.length ? `**${m.open.unreadable.length} unreadable**` : 'yes') : '—';
    const c = m.close ? (m.close.closed ? 'yes' : '**no**') : '—';
    const d = m.hover ? (m.hover.opened ? `"${m.hover.label}" ${m.hover.links} links${m.hover.unreadable?.length ? ' · **unreadable**' : ''}${m.hover.broken?.length ? ' · **rows broken**' : ''}${m.hover.unstyled?.length ? ' · **theme link colour**' : ''}` : '**not shown**') : '—';
    md.push(`| ${m.width} | ${m.find.mode} | ${t} | ${o} | ${rd} | ${c} | ${d} |`);
  }
  md.push('');
} else md.push('## Menu', '', 'Not run: menu-qa.js not found next to run-qa.mjs.', '');
if (run.semantics) {
  md.push('## Semantics', '', 'Header/footer from Theme Builder templates (Elementor stage) and rendered once, menu / link-list text is a link, phone and e-mail linked, no Button widget without a surface, no language switcher faked as text, no "#" links.', '');
  const sl = issues.filter((i) => i.cat === 'semantics');
  if (!sl.length) md.push('No issues.', ''); else { for (const i of sl.slice(0, 40)) md.push(`- ${i.sev} · ${i.section} · ${i.msg}`); md.push(''); }
}
md.push('## Manual checks (not measurable by the script)', '', '- Contrast of text over photos (the contrast check skips text on images).', '- Mega-menu panels beyond the first top item, sub-menu accordions inside the mobile menu, keyboard navigation of the menu.', '- Hover / focus states, sliders (swipe + keyboard), accordions, tabs, forms.', '- Animations play as in the source.', '');
if (fails.length) { md.push('## Gate failures', ''); for (const f of fails) md.push(`- ${f}`); md.push(''); }
fs.writeFileSync(path.join(OUT, `${NAME}.md`), md.join('\n'));
fs.writeFileSync(path.join(OUT, `${NAME}.json`), JSON.stringify(run, null, 1));
console.log(`\nFigma Match Score: overall ${run.scorecard.overall ?? '—'}% · desktop ${run.scorecard.desktop ?? '—'} · tablet ${run.scorecard.tablet ?? '—'} · mobile ${run.scorecard.mobile ?? '—'} · issues ${counts.critical} critical / ${counts.major} major / ${counts.minor} minor`);
console.log(`${run.pass ? 'PASS' : 'FAIL'} — report: ${path.join(OUT, NAME + '.md')}`);
if (fails.length) console.log(fails.slice(0, 15).map((f) => '  - ' + f).join('\n'));
process.exit(run.pass ? 0 : 1);
