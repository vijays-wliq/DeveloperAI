/**
 * Basic accessibility + link inventory for a built page (any builder). Run once at desktop width.
 * Returns { links: [{href, text, section}], a11y: [{sev, rule, section, msg}] }.
 * run-qa.mjs then requests every http(s) link from Node to find broken ones.
 *
 * Checks (basic, automatable; not a full WCAG audit):
 *   html lang · exactly one h1 · heading levels not skipped · images have alt (alt="" is fine for
 *   decoration) · links and buttons have a name · form fields have a label · duplicate ids ·
 *   text contrast against a solid background (WCAG AA: 4.5, large text 3). Text over images is
 *   skipped: contrast there needs a person to look.
 */
(() => {
	const root = document.body;
	const WRAP = 'main, .elementor[data-elementor-type], #page, .site, .site-content, #content, .wp-site-blocks, #main';
	const expand = ( els ) => els.flatMap( ( e ) => ( e.matches( WRAP ) ? expand( [ ...e.children ] ) : [ e ] ) );
	const secs = expand( [ ...root.children ] ).filter( ( e ) => e.id !== 'wpadminbar' && e.getBoundingClientRect().height > 0 && ! /^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE)$/.test( e.tagName ) );
	const secOf = ( el ) => { const i = secs.findIndex( ( s ) => s.contains( el ) ); return i < 0 ? 'page' : 's' + i; };
	const visible = ( el ) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle( el ); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
	const skip = ( el ) => !! el.closest( '#wpadminbar, .swiper-slide-duplicate, .slick-cloned, [aria-hidden="true"], .skip-link, .screen-reader-text, .sr-only, .visually-hidden' );
	const a11y = [];
	const seen = new Set();
	const add = ( sev, rule, el, msg ) => { const k = rule + msg; if ( seen.has( k ) ) { return; } seen.add( k ); a11y.push( { sev, rule, section: el ? secOf( el ) : 'page', msg } ); };
	const name = ( el ) => ( el.getAttribute( 'aria-label' ) || el.getAttribute( 'title' ) || ( el.getAttribute( 'aria-labelledby' ) && document.getElementById( el.getAttribute( 'aria-labelledby' ) )?.textContent ) || el.innerText || [ ...el.querySelectorAll( 'img[alt], svg title' ) ].map( ( i ) => i.getAttribute( 'alt' ) || i.textContent ).join( ' ' ) || '' ).trim();

	if ( ! document.documentElement.lang ) { add( 'major', 'a11y.html-lang', null, '<html> has no lang attribute' ); }
	const h1 = [ ...document.querySelectorAll( 'h1' ) ].filter( ( h ) => visible( h ) && ! skip( h ) );
	if ( h1.length !== 1 ) { add( 'major', 'a11y.h1-count', h1[ 1 ] || null, `${ h1.length } visible h1 (need exactly 1)` ); }
	let last = 0;
	for ( const h of document.querySelectorAll( 'h1, h2, h3, h4, h5, h6' ) ) {
		if ( ! visible( h ) || skip( h ) ) { continue; }
		const l = +h.tagName[ 1 ];
		if ( last && l > last + 1 ) { add( 'minor', 'a11y.heading-skip', h, `h${ last } → h${ l } skips a level: "${ h.textContent.trim().slice( 0, 30 ) }"` ); }
		last = l;
	}
	for ( const img of document.querySelectorAll( 'img' ) ) {
		if ( skip( img ) || img.getAttribute( 'role' ) === 'presentation' || ! visible( img ) ) { continue; }
		if ( ! img.hasAttribute( 'alt' ) ) { add( 'major', 'a11y.img-alt', img, `image without alt: ${ ( img.currentSrc || img.src ).split( '/' ).pop().slice( 0, 40 ) }` ); }
	}
	for ( const el of document.querySelectorAll( 'a[href], button, [role="button"]' ) ) {
		if ( skip( el ) || ! visible( el ) ) { continue; }
		if ( ! name( el ) ) { add( 'major', 'a11y.control-name', el, `${ el.tagName.toLowerCase() } with no text or label (${ ( el.getAttribute( 'href' ) || el.className || '' ).toString().slice( 0, 40 ) })` ); }
	}
	for ( const f of document.querySelectorAll( 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea' ) ) {
		if ( skip( f ) || ! visible( f ) ) { continue; }
		const lab = ( f.id && document.querySelector( `label[for="${ CSS.escape( f.id ) }"]` ) ) || f.closest( 'label' ) || f.getAttribute( 'aria-label' ) || f.getAttribute( 'aria-labelledby' );
		if ( ! lab ) { add( f.placeholder ? 'minor' : 'major', 'a11y.field-label', f, `form field without label${ f.placeholder ? ` (placeholder only: "${ f.placeholder.slice( 0, 30 ) }")` : '' }` ); }
	}
	const ids = {};
	for ( const el of document.querySelectorAll( '[id]' ) ) { if ( ! skip( el ) ) { ids[ el.id ] = ( ids[ el.id ] || 0 ) + 1; } }
	for ( const [ id, n ] of Object.entries( ids ) ) { if ( n > 1 && id ) { add( 'minor', 'a11y.duplicate-id', document.getElementById( id ), `id "${ id.slice( 0, 30 ) }" used ${ n }×` ); } }

	// Contrast against the nearest solid background; skipped when an image/gradient sits behind.
	const rgba = ( s ) => { const m = /rgba?\(([^)]+)\)/.exec( s || '' ); if ( ! m ) { return null; } const p = m[ 1 ].split( /[ ,/]+/ ).filter( Boolean ).map( Number ); return [ p[ 0 ], p[ 1 ], p[ 2 ], p.length > 3 ? p[ 3 ] : 1 ]; };
	const lum = ( c ) => { const f = ( v ) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ( ( v + 0.055 ) / 1.055 ) ** 2.4; }; return 0.2126 * f( c[ 0 ] ) + 0.7152 * f( c[ 1 ] ) + 0.0722 * f( c[ 2 ] ); };
	const bgOf = ( el ) => {
		for ( let p = el; p; p = p.parentElement ) {
			const cs = getComputedStyle( p );
			if ( cs.backgroundImage !== 'none' ) { return null; }
			const c = rgba( cs.backgroundColor );
			if ( c && c[ 3 ] >= 0.9 ) { return c; }
			if ( c && c[ 3 ] > 0.1 ) { return null; }
		}
		return [ 255, 255, 255, 1 ];
	};
	// One issue per colour pair (a brand colour fails everywhere it is used). Minor: when the pair is
	// Figma's own colours, it is a design decision to raise with the designer, not a build defect.
	const pairs = new Map();
	for ( const t of document.querySelectorAll( 'p, h1, h2, h3, h4, h5, h6, a, li, span, label, button, .elementor-button-text' ) ) {
		if ( skip( t ) || ! visible( t ) ) { continue; }
		if ( ! [ ...t.childNodes ].some( ( n ) => n.nodeType === 3 && n.textContent.trim() ) ) { continue; }
		const cs = getComputedStyle( t );
		const fg = rgba( cs.color ), bg = bgOf( t );
		if ( ! fg || ! bg || fg[ 3 ] < 0.5 ) { continue; }
		const L1 = lum( fg ), L2 = lum( bg ), ratio = ( Math.max( L1, L2 ) + 0.05 ) / ( Math.min( L1, L2 ) + 0.05 );
		const size = parseFloat( cs.fontSize ), bold = +cs.fontWeight >= 700;
		const need = size >= 24 || ( bold && size >= 18.66 ) ? 3 : 4.5;
		if ( ratio < need ) {
			const k = `${ cs.color } on rgb(${ bg.slice( 0, 3 ).join( ', ' ) })`;
			const p = pairs.get( k ) || { el: t, ratio, need, n: 0, sample: t.textContent.trim().slice( 0, 30 ) };
			p.n++; pairs.set( k, p );
		}
	}
	for ( const [ k, p ] of pairs ) { add( 'minor', 'a11y.contrast', p.el, `contrast ${ p.ratio.toFixed( 2 ) } < ${ p.need }: ${ k } on ${ p.n } text(s), e.g. "${ p.sample }" — if Figma uses these colours, raise with the designer` ); }

	const links = [];
	const seenHref = new Set();
	for ( const a of document.querySelectorAll( 'a' ) ) {
		if ( skip( a ) ) { continue; }
		const raw = ( a.getAttribute( 'href' ) || '' ).trim();
		const key = raw + '|' + secOf( a );
		if ( seenHref.has( key ) ) { continue; }
		seenHref.add( key );
		let kind = 'http';
		if ( ! raw || raw === '#' || /^javascript:/i.test( raw ) ) { kind = 'placeholder'; }
		else if ( raw[ 0 ] === '#' ) { kind = document.getElementById( decodeURIComponent( raw.slice( 1 ) ) ) ? 'anchor-ok' : 'anchor-missing'; }
		else if ( /^mailto:/i.test( raw ) ) { kind = /^mailto:[^@\s]+@[^@\s]+\.[^@\s]+/i.test( raw ) ? 'mailto' : 'mailto-bad'; }
		else if ( /^tel:/i.test( raw ) ) { kind = raw.replace( /\D/g, '' ).length >= 7 ? 'tel' : 'tel-bad'; }
		links.push( { href: kind === 'http' ? a.href : raw, kind, text: ( name( a ) || '' ).slice( 0, 30 ), section: secOf( a ), visible: visible( a ) } );
	}
	return { links, a11y };
})()
