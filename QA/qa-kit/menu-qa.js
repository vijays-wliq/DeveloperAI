// Menu QA (runs inside the page; run-qa.mjs drives it at every width). Replaces the manual
// "open the mobile menu" check: a menu that looked right on the static screenshot was unusable
// (white items on a white dropdown, hamburger dark on a dark header, toggle pushed off-screen).
//
//   window.__irMenu.find()        → { mode: 'toggle' | 'inline' | 'none', toggle: {...}, items: n }
//   window.__irMenu.open()        → clicks the toggle (mobile/tablet), waits, returns checks
//   window.__irMenu.close()       → Escape / toggle again, returns whether it closed
//   window.__irMenu.hoverTarget() → desktop: centre of the first top item that has a sub-menu
//   window.__irMenu.dropdown()    → desktop, after a real hover: is a sub-menu visible and usable
(function () {
	const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const c = getComputedStyle(el); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' && +c.opacity > 0.05; };
	const rgb = (s) => (String(s).match(/[\d.]+/g) || []).map(Number);
	const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
	const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
	// Effective background behind an element: first non-transparent background up the tree.
	// Effective background = what is actually painted under the element's centre: walk the stack at
	// that point (overlay panels often paint their background on a sibling or a fixed layer, not on
	// an ancestor). null when a background image / gradient is involved (not judged).
	const bgOf = (el) => {
		const r = el.getBoundingClientRect();
		const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
		// Off-screen items (end of a long scrolling menu) are not judged: nothing painted to compare.
		if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return null;
		const stack = document.elementsFromPoint(x, y);
		const at = stack.findIndex((e) => e === el || el.contains(e));
		const list = at >= 0 ? stack.slice(at + 1) : stack;
		for (const e of list) {
			const c = getComputedStyle(e);
			if (c.backgroundImage !== 'none') return null;
			// background painted by a pseudo-element (common for bars and overlays)
			for (const pe of ['::before', '::after']) { const q = getComputedStyle(e, pe); if (q.content !== 'none' && q.backgroundImage !== 'none') return null; const pv = rgb(q.backgroundColor); if (q.content !== 'none' && pv.length >= 3 && (pv[3] === undefined || pv[3] > 0.5)) return pv.slice(0, 3); }
			const v = rgb(c.backgroundColor);
			if (v.length >= 3 && (v[3] === undefined || v[3] > 0.5)) return v.slice(0, 3);
		}
		return [255, 255, 255];
	};
	// Colour of the text a link actually paints (a container link's own colour is not what shows).
	const textCol = (a) => { const tw = document.createTreeWalker(a, 4); let n; while ((n = tw.nextNode())) if (n.textContent.trim()) return rgb(getComputedStyle(n.parentElement).color).slice(0, 3); return rgb(getComputedStyle(a).color).slice(0, 3); };
	// A link row (text + small chevron/icon) must stay one line: icon centre within the text line.
	const rowBroken = (a) => {
		const icon = [ ...a.querySelectorAll('img, svg') ].find((i) => { const r = i.getBoundingClientRect(); return vis(i) && r.width <= 40 && r.height <= 40; });
		const tw = document.createTreeWalker(a, 4); let n, tr = null;
		while ((n = tw.nextNode())) if (n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); tr = rg.getBoundingClientRect(); break; }
		if (!icon || !tr || !tr.height) return false;
		const ir = icon.getBoundingClientRect(); const cy = ir.top + ir.height / 2;
		return cy < tr.top - 4 || cy > tr.bottom + 4;
	};
	const header = () => document.querySelector('[data-elementor-type="header"]') || document.querySelector('header') || document.body;
	const TOGGLE = '[aria-controls][aria-expanded], .elementor-menu-toggle, .e-n-menu-toggle, button[class*="hamburger"], [class*="menu-toggle"], [class*="nav-toggle"]';
	const toggleEl = () => [ ...header().querySelectorAll(TOGGLE) ].find(vis) || null;
	const iconColour = (t) => { const s = t.querySelector('svg, i, span') || t; const c = getComputedStyle(s); const fill = rgb(c.fill); return fill.length >= 3 && c.fill !== 'none' ? fill.slice(0, 3) : rgb(c.color).slice(0, 3); };
	const menuLinks = () => [ ...document.querySelectorAll('nav a, .elementor-nav-menu a, .e-n-menu-title, [role="menu"] a, [class*="menu"] li > a') ].filter(vis);
	const topBlocker = (el) => { const r = el.getBoundingClientRect(); const x = Math.min(innerWidth - 1, Math.max(0, r.left + Math.min(r.width / 2, 20))), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)); const t = document.elementFromPoint(x, y); return !t || el.contains(t) || t.contains(el) || t.closest('a, button') === el.closest('a, button') ? null : (t.className || t.tagName).toString().slice(0, 50); };
	const api = {
		find() {
			const t = toggleEl();
			if (t) {
				const r = t.getBoundingClientRect(); const bg = bgOf(t);
				return { mode: 'toggle', toggle: { cls: (t.className || '').toString().slice(0, 50), x: Math.round(r.left), w: Math.round(r.width), inViewport: r.left >= 0 && r.right <= innerWidth + 1, contrast: bg ? Math.round(ratio(iconColour(t), bg) * 10) / 10 : null, named: !!(t.getAttribute('aria-label') || t.textContent.trim()), expanded: t.getAttribute('aria-expanded') } };
			}
			const items = menuLinks().filter((a) => header().contains(a));
			return { mode: items.length ? 'inline' : 'none', items: items.length };
		},
		async open() {
			const t = toggleEl(); if (!t) return { opened: false };
			const before = menuLinks().length;
			t.click();
			await new Promise((r) => setTimeout(r, 700));
			const links = menuLinks().filter((a) => !header().querySelector('.elementor-nav-menu--main')?.contains(a) || true);
			const shown = links.length - before;
			const ctrl = t.getAttribute('aria-controls') && document.getElementById(t.getAttribute('aria-controls'));
			const panel = (ctrl && vis(ctrl) && ctrl) || links.map((a) => a.closest('nav, [class*="dropdown"], [class*="menu-content"], [class*="panel"]')).find((p) => p && vis(p));
			const pr = panel ? panel.getBoundingClientRect() : null;
			const sample = links.slice(-12);
			const unreadable = sample.filter((a) => { const bg = bgOf(a); return bg && ratio(textCol(a), bg) < 3; }).map((a) => a.textContent.trim().slice(0, 24));
			const covered = sample.map((a) => topBlocker(a)).filter(Boolean);
			return {
				opened: shown > 0 || !!(panel && vis(panel)), newLinks: shown, expanded: t.getAttribute('aria-expanded'),
				panel: pr ? { x: Math.round(pr.left), w: Math.round(pr.width), h: Math.round(pr.height), fullWidth: pr.width >= innerWidth * 0.9 } : null,
				unreadable, covered: covered.slice(0, 3), overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
				submenuToggles: (panel || document).querySelectorAll('[aria-expanded]:not(' + TOGGLE + '), .sub-arrow, [class*="dropdown-toggle"], .e-n-menu-dropdown-icon').length,
			};
		},
		async close() {
			const t = toggleEl();
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			await new Promise((r) => setTimeout(r, 400));
			if (t && t.getAttribute('aria-expanded') === 'true') { t.click(); await new Promise((r) => setTimeout(r, 500)); }
			return { closed: !t || t.getAttribute('aria-expanded') !== 'true', overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth) };
		},
		hoverTarget() {
			const li = [ ...header().querySelectorAll('li') ].find((l) => vis(l) && l.querySelector('ul, [class*="dropdown"], [class*="sub-menu"], .e-n-menu-content') && l.querySelector('a'));
			const item = li ? li.querySelector('a') : [ ...header().querySelectorAll('.e-n-menu-title') ].find(vis);
			if (!item) return null;
			const r = item.getBoundingClientRect();
			window.__irMenuBefore = new Set([ ...document.querySelectorAll('a') ].filter(vis));
			return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: item.textContent.trim().slice(0, 30) };
		},
		dropdown() {
			// Only links that the hover revealed (not the utility bar or links that were already shown).
			const before = window.__irMenuBefore || new Set();
			const sub = [ ...document.querySelectorAll('a') ].filter(vis).filter((a) => !before.has(a));
			const added = sub.length;
			const unreadable = sub.slice(0, 12).filter((a) => { const bg = bgOf(a); return bg && ratio(textCol(a), bg) < 3; }).map((a) => a.textContent.trim().slice(0, 24));
			const outside = sub.filter((a) => { const r = a.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).length;
			const broken = sub.filter(rowBroken).map((a) => a.textContent.trim().slice(0, 24));
			// The panel the hover opened: smallest ancestor holding every revealed link. Each small icon
			// in it (chevron) must sit on the text line of a link — a row split by the browser (nested
			// link) leaves the chevron on its own line under the text.
			let panel = sub[0] ? sub[0].parentElement : null;
			while (panel && !sub.every((a) => panel.contains(a))) panel = panel.parentElement;
			if (panel && panel !== document.body) {
				const lines = sub.map((a) => { const tw = document.createTreeWalker(a, 4); let n; while ((n = tw.nextNode())) if (n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); return rg.getBoundingClientRect(); } return null; }).filter((r) => r && r.height);
				const icons = [ ...panel.querySelectorAll('img, svg') ].filter((i) => { const r = i.getBoundingClientRect(); return vis(i) && r.width <= 40 && r.height <= 40 && !i.closest('svg svg'); });
				for (const i of icons) { const r = i.getBoundingClientRect(); const cy = r.top + r.height / 2; if (!lines.some((l) => cy >= l.top - 4 && cy <= l.bottom + 4)) { broken.push('icon off its text line'); break; } }
			}
			const probe = document.createElement('a'); probe.href = '#'; document.body.appendChild(probe); const def = rgb(getComputedStyle(probe).color).slice(0, 3).join(); probe.remove();
			const unstyled = sub.filter((a) => { const w = a.closest('.elementor-widget, li, p, div'); return textCol(a).join() === def && w && rgb(getComputedStyle(w).color).slice(0, 3).join() !== def; }).map((a) => a.textContent.trim().slice(0, 24));
			return { opened: added > 0 || sub.length > 0, links: sub.length, unreadable, outside, broken, unstyled, overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth) };
		},
	};
	window.__irMenu = api;
})();
