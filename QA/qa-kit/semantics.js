// Semantic QA: checks what the page IS, not only what it looks like. Inventory/visual checks passed
// while the header and footer were page sections, footer links were plain text and the language
// switcher was text + a flag image. Run on the live page (logged-in tab), after inventory.js.
//
//   const r = irSemantics(document, { expectTemplates: true });   // → { counts, issues }
//
// Issues (sev: critical | major | minor):
//   header/footer not from a Theme Builder template, or rendered twice;
//   short text in the header/footer that is not a link (menu/link-list text must be a link);
//   phone number / e-mail address not linked (tel: / mailto:);
//   link with href "#" or empty (needs a target from decisions.json "links");
//   image icon in a social row without a link;
//   a Button widget with no visible surface (looks like a link: should be a link, not a button);
//   language switcher faked (a language name as plain text in the header);
//   a link inside a link (invalid HTML: the browser splits it — rows break, text loses its colour);
//   a linked text showing the theme's default link colour instead of its widget's colour.
// opt.html: the page's raw HTML (optional) — nested links are certain there; the DOM only shows traces.
function irSemantics(doc, opt = {}) {
	const win = doc.defaultView;
	const issues = [];
	const add = (sev, where, issue, detail) => issues.push({ sev, where, issue, detail: String(detail || '').slice(0, 120) });
	const H = doc.querySelectorAll('[data-elementor-type="header"]');
	const F = doc.querySelectorAll('[data-elementor-type="footer"]');
	const inPage = doc.querySelectorAll('[data-elementor-type="wp-page"] header, [data-elementor-type="wp-page"] footer');
	if (opt.expectTemplates !== false) {
		if (H.length !== 1) add('critical', 'header', H.length ? 'header rendered more than once' : 'header is not a Theme Builder template', `${H.length} header template(s)`);
		if (F.length !== 1) add('critical', 'footer', F.length ? 'footer rendered more than once' : 'footer is not a Theme Builder template', `${F.length} footer template(s)`);
		if (inPage.length) add('critical', 'page', 'header/footer built inside the page', `${inPage.length} element(s)`);
	}
	// Plain HTML (no Elementor): the page's own <header> / <footer>.
	const chrome = [ ...H, ...F, ...inPage ].length ? [ ...H, ...F, ...inPage ] : [ ...doc.querySelectorAll( 'body > header, body > footer, header[role="banner"], footer[role="contentinfo"]' ) ];
	const visible = ( el ) => { const r = el.getBoundingClientRect(); const c = win.getComputedStyle( el ); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.display !== 'none'; };
	const PHONE = /^\+?[\d\s().-]{7,}$/, EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i, LANG = /^(english|español|français|deutsch|italiano|português|en|es|fr|de)$/i;
	const textOf = ( el ) => el.textContent.replace( /\s+/g, ' ' ).trim();
	let texts = 0;
	for ( const root of chrome ) {
		const where = root.dataset.elementorType || root.tagName.toLowerCase();
		// Elementor: text widgets. Plain HTML (Track B HTML stage): leaf text elements.
		const textEls = root.querySelector( '.elementor-widget' ) ? root.querySelectorAll( '.elementor-widget-text-editor, .elementor-widget-heading' )
			: [ ...root.querySelectorAll( 'p, span, li, h1, h2, h3, h4, h5, h6, div' ) ].filter( ( e ) => ! e.closest( 'a, button, nav, form' ) && ! e.querySelector( 'p, span, li, div, h1, h2, h3, h4, h5, h6, a' ) && e.textContent.trim() );
		for ( const w of textEls ) {
			if ( ! visible( w ) ) continue;
			const t = textOf( w );
			texts++;
			if ( LANG.test( t ) ) { add( 'major', where, 'language switcher faked as text', t ); continue; }
			if ( w.querySelector( 'a' ) ) continue;
			if ( PHONE.test( t ) && t.replace( /\D/g, '' ).length >= 7 ) add( 'major', where, 'phone not linked (tel:)', t );
			else if ( EMAIL.test( t ) ) add( 'major', where, 'e-mail not linked (mailto:)', t );
			else if ( t.length <= 40 && ! /[.!?:]$/.test( t ) ) {
				// Only list-like text: 2+ short texts of the same size side by side (menu / link column).
				// A lone label ("Location", "Follow us") or a heading is not a link.
				// A label right before a block of links / a form / icons ("Call Us", "Follow us",
				// "Stay Up to Date") is a column heading, not a link.
				const isLabel = ( e ) => { const n = e.nextElementSibling; return !! n && ( !! n.querySelector( 'a, form, input, img, svg' ) || n.matches( 'a, form' ) ); };
				if ( isLabel( w ) ) continue;
				const fs = win.getComputedStyle( w ).fontSize;
				const sibs = [ ...w.parentElement.children ].filter( ( s ) => s !== w && ( s.matches( '.elementor-widget-text-editor, .elementor-widget-heading' ) || ( ! root.querySelector( '.elementor-widget' ) && s.matches( 'p, span, li, div' ) ) ) && ! s.querySelector( 'a' ) && ! isLabel( s ) && textOf( s ).length <= 40 && win.getComputedStyle( s ).fontSize === fs );
				if ( sibs.length ) add( 'major', where, 'menu / link-list text is not a link', t );
			}
		}
		// social row: icons without links
		for ( const img of root.querySelectorAll( 'img' ) ) {
			if ( ! visible( img ) || img.closest( 'a' ) ) continue;
			const r = img.getBoundingClientRect();
			if ( r.width <= 40 && r.height <= 40 && /item|social|facebook|twitter|linkedin|youtube|instagram/i.test( img.src ) ) add( 'major', where, 'social icon without a link', img.src.split( '/' ).pop() );
		}
		if ( ! root.querySelector( 'a[href="/"], a[href$="://' + win.location.host + '/"]' ) && /header/.test( where ) ) add( 'minor', where, 'logo does not link home', '' );
	}
	// links without a target, anywhere
	for ( const a of doc.querySelectorAll( doc.querySelector( '[data-elementor-type]' ) ? '[data-elementor-type] a' : 'body a' ) ) {
		if ( ! visible( a ) ) continue;
		const h = a.getAttribute( 'href' );
		if ( h === null || h === '' || h === '#' ) add( 'minor', a.closest( '[data-elementor-type]' )?.dataset.elementorType || ( a.closest( 'header' ) ? 'header' : a.closest( 'footer' ) ? 'footer' : 'page' ), 'link without a target (#)', textOf( a ) || a.querySelector( 'img' )?.src.split( '/' ).pop() || '(icon)' );
	}
	// buttons that look like links (no fill, no border)
	for ( const b of doc.querySelectorAll( '.elementor-widget-button .elementor-button' ) ) {
		if ( ! visible( b ) ) continue;
		const c = win.getComputedStyle( b );
		const fill = c.backgroundColor !== 'rgba(0, 0, 0, 0)' && c.backgroundColor !== 'transparent';
		const border = parseFloat( c.borderTopWidth ) > 0 && c.borderTopStyle !== 'none';
		if ( ! fill && ! border ) add( 'major', b.closest( '[data-elementor-type]' )?.dataset.elementorType || 'page', 'Button widget used for a link (no surface)', textOf( b ) );
	}
	// Nested links. Raw source: an <a> opened while another is open. DOM traces: <a> inside <a>, or
	// clones of one Elementor <a> (same data-id) made by the parser when it splits a nested link.
	const nested = new Set();
	if ( typeof opt.html === 'string' ) {
		let depth = 0; const re = /<(\/?)a(?=[\s>])[^>]*>/gi; let m;
		const body = opt.html.replace( /<script[\s\S]*?<\/script>|<!--[\s\S]*?-->|<template[\s\S]*?<\/template>/gi, '' );
		while ( ( m = re.exec( body ) ) ) { if ( m[ 1 ] ) depth = Math.max( 0, depth - 1 ); else { if ( depth > 0 ) nested.add( ( body.slice( m.index, m.index + 300 ).match( />([^<]{2,40})</ ) || [] )[ 1 ] || 'source' ); depth++; } }
	}
	for ( const a of doc.querySelectorAll( 'a a' ) ) nested.add( textOf( a ).slice( 0, 30 ) || 'dom' );
	const byId = {};
	for ( const a of doc.querySelectorAll( 'a[data-id]' ) ) if ( ! a.closest( '.e-loop-item, .swiper-slide, [data-elementor-type="loop-item"]' ) ) ( byId[ a.dataset.id ] ||= [] ).push( a );
	for ( const list of Object.values( byId ) ) if ( list.length > 1 ) nested.add( ( list.map( textOf ).find( Boolean ) || list[ 0 ].getAttribute( 'href' ) || list[ 0 ].dataset.id ).slice( 0, 30 ) );
	if ( nested.size ) add( 'critical', 'page', 'link inside a link (browser splits it: broken rows, wrong colours)', [ ...nested ].slice( 0, 6 ).join( ' · ' ) );
	// Linked text in the theme's default link colour while its widget sets another colour: the link
	// was never styled (pink e-mail in a grey footer). Elementor only; hidden panels are checked too.
	if ( doc.querySelector( '.elementor-widget' ) ) {
		const probe = doc.createElement( 'a' ); probe.href = '#'; doc.body.appendChild( probe ); const def = win.getComputedStyle( probe ).color; probe.remove();
		const seen = new Set();
		for ( const a of doc.querySelectorAll( '.elementor-widget a[href]' ) ) {
			if ( a.closest( '.screen-reader-text, .skip-link, .elementor-screen-only' ) ) continue;
			const tw = doc.createTreeWalker( a, 4 ); let n, col = null;
			while ( ( n = tw.nextNode() ) ) if ( n.textContent.trim() ) { col = win.getComputedStyle( n.parentElement ).color; break; }
			const wcol = win.getComputedStyle( a.closest( '.elementor-widget' ) ).color;
			const t = textOf( a ).slice( 0, 30 );
			if ( col === def && wcol !== def && ! seen.has( t ) ) { seen.add( t ); add( 'major', a.closest( '[data-elementor-type]' )?.dataset.elementorType || 'page', 'link shows the theme default link colour (not styled)', `${ t } (${ def }, widget ${ wcol })` ); }
		}
	}
	const counts = { checkedTexts: texts, critical: 0, major: 0, minor: 0 };
	issues.forEach( ( i ) => counts[ i.sev ]++ );
	return { counts, issues };
}
if ( typeof module !== 'undefined' ) module.exports = { irSemantics };
