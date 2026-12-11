// Logged-in / draft-page QA in ONE paste (the headless run-qa.mjs is not logged in, so WordPress
// drafts show a login page there). Paste this file, then the in-page check files, into the DevTools
// console of the draft page (any width), then run:
//
//   await irBrowserQA({ expect: <contents of <page>.expect.json or null>, widths: [1920,1366,1024,768,375,320] })
//
// It opens the same page in same-origin iframes (so the login cookie applies) at every width and runs:
// Figma match (match-score.js, at the frame width), responsive (responsive-qa.js), menu (menu-qa.js:
// toggle, open, readable, close; the desktop hover is NOT real here — check the sub-menu by hand),
// semantics (semantics.js, widest width). Visual match needs a screenshot: use run-qa.mjs on a
// published URL for that. Returns { summary, widths, figma, semantics } and prints a table.
//
// Needs, pasted first (same console): match-score.js, responsive-qa.js, menu-qa.js, semantics.js.
async function irBrowserQA(opt = {}) {
	const WIDTHS = opt.widths || [ 1920, 1366, 1024, 768, 375, 320 ];
	const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
	const src = (fn) => (typeof fn === 'function' ? fn.toString() : '');
	// The check functions are taken from this window and re-run inside each iframe.
	const RESP = window.__irRespSrc || null; // optional: set to the responsive-qa.js text
	const MENU = window.__irMenuSrc || null; // optional: set to the menu-qa.js text
	const url = location.href.replace(/#.*$/, '');
	const host = document.createElement('div');
	// On screen (lazy backgrounds / images load only when they intersect the real viewport; an off-screen
	// host never loads them) but invisible and not clickable.
	host.style.cssText = 'position:fixed;left:0;top:0;opacity:0.01;pointer-events:none;z-index:-1;overflow:hidden;width:100vw;height:100vh;';
	document.body.appendChild(host);
	const frame = async (w) => {
		const f = document.createElement('iframe');
		f.style.cssText = `width:${w}px;height:${w < 768 ? 812 : 900}px;border:0`;
		f.src = url;
		host.appendChild(f);
		await new Promise((r) => { f.onload = r; setTimeout(r, 30000); });
		const d = f.contentDocument, win = f.contentWindow;
		d.getElementById('wpadminbar')?.remove(); d.documentElement.style.setProperty('margin-top', '0px', 'important');
		// settle: lazy images, entrance animations, back to top
		for (let y = 0; y < d.documentElement.scrollHeight; y += 700) { win.scrollTo(0, y); await sleep(60); }
		try { win.ScrollTrigger && win.ScrollTrigger.getAll().forEach((t) => t.animation && t.animation.progress(1)); } catch (e) {}
		d.querySelectorAll('.elementor-invisible').forEach((e) => e.classList.remove('elementor-invisible'));
		// Lazy backgrounds / images: force them in (same as run-qa SETTLE), then wait for them to decode.
		d.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; if (i.dataset.src && !i.src) i.src = i.dataset.src; });
		d.querySelectorAll('.e-lazyload, [data-e-bg-lazyload], .lazyload, .lazy').forEach((e) => { e.classList.add('e-lazyloaded', 'lazyloaded'); e.classList.remove('e-lazyload'); });
		// Elementor lazy background images: shown only once the container has .e-lazyloaded.
		d.querySelectorAll('.e-con, .elementor-section, .elementor-column').forEach((e) => e.classList.add('e-lazyloaded'));
		await sleep(800);
		win.scrollTo(0, 0); await sleep(400);
		return { f, d, win };
	};
	const out = { url, widths: [], figma: null, semantics: null };
	for (const w of WIDTHS) {
		const { f, d, win } = await frame(w);
		const row = { width: w };
		if (RESP) { const r = await win.eval(RESP); row.overflowX = r.pageOverflowX; row.severe = Object.values(r.issues).flat().filter((m) => /^(outside viewport|text overflow|collapsed image|overlay)/.test(m)); row.warnings = Object.values(r.issues).flat().length - row.severe.length; }
		if (MENU) { win.eval(MENU); const m = { find: win.__irMenu.find() }; if (m.find.mode === 'toggle') { m.open = await win.__irMenu.open(); m.close = await win.__irMenu.close(); }
			else if (m.find.mode === 'inline') {
				// No real mouse here: send the hover events JS menus listen to (Elementor mega menu, most
				// dropdown scripts). A CSS-only :hover menu does not open this way: reported as unverified.
				const t = win.__irMenu.hoverTarget();
				const el = t && d.elementFromPoint(t.x, t.y);
				if (el) {
					for (const type of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'mousemove']) el.dispatchEvent(new win.MouseEvent(type, { bubbles: type.endsWith('over') || type === 'mousemove', clientX: t.x, clientY: t.y, view: win }));
					await sleep(800);
					m.hover = { ...t, ...win.__irMenu.dropdown() };
				}
			}
			row.menu = m; }
		if (opt.expect && w === opt.expect.width && window.__irScoreSrc) { win.eval(window.__irScoreSrc); win.__irExpect = opt.expect; out.figma = await win.__irScore({ top: 25 }); }
		if (w === Math.max(...WIDTHS) && typeof window.irSemantics === 'function') { win.eval(src(window.irSemantics)); let html = null; try { html = await (await fetch(f.src, { credentials: 'include' })).text(); } catch (e) {} out.semantics = win.irSemantics(d, { expectTemplates: !!d.querySelector('[data-elementor-type]'), html }); }
		out.widths.push(row);
		f.remove();
	}
	host.remove();
	const crit = [];
	for (const r of out.widths) {
		if (r.overflowX > 0) crit.push(`${r.width}: sideways scroll ${r.overflowX}px`);
		(r.severe || []).forEach((m) => crit.push(`${r.width}: ${m}`));
		const m = r.menu; if (!m) continue;
		if (r.width < 1025 && m.find.mode === 'none') crit.push(`${r.width}: no menu / toggle`);
		if (m.find.toggle && !m.find.toggle.inViewport) crit.push(`${r.width}: menu toggle off screen`);
		if (m.find.toggle?.contrast != null && m.find.toggle.contrast < 3) crit.push(`${r.width}: menu toggle contrast ${m.find.toggle.contrast}:1`);
		if (m.open && !m.open.opened) crit.push(`${r.width}: menu does not open`);
		if (m.open?.unreadable?.length) crit.push(`${r.width}: menu items unreadable: ${m.open.unreadable.slice(0, 3).join(', ')}`);
		if (m.open?.overflowX > 0) crit.push(`${r.width}: open menu scrolls sideways`);
		if (m.hover?.opened) {
			if (m.hover.unreadable?.length) crit.push(`${r.width}: sub-menu items unreadable: ${m.hover.unreadable.slice(0, 3).join(', ')}`);
			if (m.hover.broken?.length) crit.push(`${r.width}: sub-menu rows broken (icon not on the text line): ${m.hover.broken.slice(0, 3).join(', ')}`);
			if (m.hover.unstyled?.length) crit.push(`${r.width}: sub-menu links in the theme default link colour: ${m.hover.unstyled.slice(0, 3).join(', ')}`);
			if (m.hover.outside) crit.push(`${r.width}: ${m.hover.outside} sub-menu link(s) outside the screen`);
		}
	}
	(out.semantics?.issues || []).filter((i) => i.sev === 'critical').forEach((i) => crit.push(`semantics: ${i.issue} ${i.detail}`));
	// Same Figma gates as run-qa.mjs: page >= 90%, every section >= 85% (opt.min / opt.minSection).
	const gates = [];
	if (out.figma) {
		if (out.figma.score < (opt.min ?? 90)) gates.push(`Figma ${out.figma.score}% < ${opt.min ?? 90}%`);
		for (const sct of out.figma.sections || []) if (sct.score != null && sct.score < (opt.minSection ?? 85)) gates.push(`section ${sct.id} ${sct.score}% < ${opt.minSection ?? 85}%`);
	}
	out.summary = { pass: !crit.length && !gates.length, critical: crit, gates, figmaScore: out.figma?.score ?? null, semantics: out.semantics?.counts || null, dropdown: out.widths.filter((r) => r.menu?.find.mode === 'inline').map((r) => `${r.width}: ${r.menu.hover ? (r.menu.hover.opened ? 'opened by hover events, ' + r.menu.hover.links + ' links' : 'did not open with hover events (CSS-only :hover?) - check with run-qa.mjs') : 'not tested'}`), note:'visual match (screenshot vs Figma) is not part of the console route: run run-qa.mjs on a published URL for it' };
	console.table(out.widths.map((r) => ({ width: r.width, sideways: r.overflowX, severe: (r.severe || []).length, warnings: r.warnings, menu: r.menu ? r.menu.find.mode + (r.menu.open ? (r.menu.open.opened ? ' opens' : ' NO') : '') : '' })));
	console.log(out.summary.pass ? 'PASS' : 'FAIL', out.summary);
	return out;
}
