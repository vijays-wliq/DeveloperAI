/**
 * Responsive QA for a built page (any builder): run at each test width after a reload at that width
 * (resize first, then load — sliders and other JS layouts initialise at load).
 *
 *   window.__irQaRoot = document.querySelector('[data-elementor-id="123"]'); // optional, default <main>/<body>
 *   await (<this file>)   // returns the report object
 *
 * Checks, grouped per top-level section (s0, s1, …):
 *   - page horizontal overflow (must be 0)
 *   - elements outside the viewport that nothing clips (carousels/overflow-hidden parents are allowed)
 *   - nowrap text wider than its box
 *   - text below 14px
 *   - tap targets below 44px at touch widths (<= 1024)
 *   - overlay layers escaping their overlay box (.ir-overlay)
 *   - collapsed images (loaded but under 2px wide: e.g. a %-width logo in a nowrap flex row)
 *   - button labels that wrap onto a second line
 * Also open the hamburger at tablet and mobile and check that the dropdown spans the full width and
 * adds no overflow. This check is manual: click the toggle.
 * Plus section heights, to spot sections that become very tall on small screens.
 */
(async () => {
	await document.fonts.ready;
	await new Promise( ( r ) => setTimeout( r, 1200 ) );
	const vw = document.documentElement.clientWidth;
	const touch = vw <= 1024;
	// Whole page by default (header + content + footer). Wrapper elements (main, Elementor document
	// wrappers, common theme wrappers) are opened up so each real section is reported on its own.
	const root = window.__irQaRoot || document.body;
	const WRAP = 'main, .elementor[data-elementor-type], #page, .site, .site-content, #content, .wp-site-blocks, #main';
	const expand = ( els ) => els.flatMap( ( e ) => ( e.matches( WRAP ) ? expand( [ ...e.children ] ) : [ e ] ) );
	const secs = expand( [ ...root.children ] ).filter( ( e ) => e.id !== 'wpadminbar' && e.getBoundingClientRect().height > 0 && ! /^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE)$/.test( e.tagName ) );
	const secOf = ( el ) => 's' + secs.findIndex( ( s ) => s.contains( el ) );
	const clipped = ( el ) => {
		for ( let p = el.parentElement; p && p !== root; p = p.parentElement ) {
			if ( p.classList.contains( 'swiper' ) ) return true;
			const o = getComputedStyle( p ).overflowX;
			if ( o === 'hidden' || o === 'clip' ) { const pr = p.getBoundingClientRect(); if ( pr.right <= vw + 1 && pr.left >= -1 ) return true; }
		}
		return false;
	};
	const out = {};
	const add = ( s, m ) => { if ( s === 's-1' ) return; /* outside the page sections, e.g. the WP admin bar */ ( out[ s ] ||= [] ).length < 6 && out[ s ].push( m ); };
	for ( const el of root.querySelectorAll( '.elementor-element, section, div[class]' ) ) {
		const r = el.getBoundingClientRect();
		if ( ! r.width || getComputedStyle( el ).display === 'none' ) continue;
		// Closed off-canvas panels / consent dialogs are parked off-screen on purpose while hidden.
		const parked = () => { for ( let p = el; p && p !== root; p = p.parentElement ) { const c = getComputedStyle( p ); if ( c.visibility === 'hidden' || +c.opacity < 0.05 || p.getAttribute( 'aria-hidden' ) === 'true' || ( ( c.position === 'fixed' || ( c.position === 'absolute' && c.transform !== 'none' ) ) && ( () => { const q = p.getBoundingClientRect(); return q.left >= vw - 1 || q.right <= 1; } )() ) || ( c.position === 'fixed' && ( p.getAttribute( 'role' ) === 'dialog' || /modal|offcanvas|off-canvas|drawer|consent|cookie/i.test( p.className ) ) ) ) return true; } return false; };
		if ( ( r.right > vw + 1 || r.left < -1 ) && ! clipped( el ) && ! el.closest( '.is-decorative' ) && ! parked() ) add( secOf( el ), 'outside viewport ' + ( el.dataset.widget_type || el.className.split( ' ' )[ 0 ] ) + ' x' + Math.round( r.left ) + ' w' + Math.round( r.width ) );
	}
	for ( const t of root.querySelectorAll( 'p, h1, h2, h3, h4, h5, h6, .elementor-button-text, a' ) ) {
		const cs = getComputedStyle( t ); const r = t.getBoundingClientRect();
		// Skip clones and visually hidden text (skip links, screen-reader-only labels: 1px boxes).
		if ( r.width <= 2 || r.height <= 2 || t.closest( '.swiper-slide-duplicate, .slick-cloned, .screen-reader-text, .sr-only, .visually-hidden, .skip-link' ) ) continue;
		// Vertical text (writing-mode vertical-*): the line runs along the height.
		const vertical = /^vertical/.test( cs.writingMode ) || !! t.closest( '.ir-vertical-up, .ir-vertical-down' );
		const over = vertical ? t.scrollHeight > t.clientHeight + 2 : t.scrollWidth > t.clientWidth + 2;
		if ( over && cs.whiteSpace === 'nowrap' && ! clipped( t ) ) add( secOf( t ), 'text overflow (nowrap) ' + t.textContent.trim().slice( 0, 24 ) );
		if ( parseFloat( cs.fontSize ) < 14 && t.textContent.trim() ) add( secOf( t ), 'small text ' + cs.fontSize + ' ' + t.textContent.trim().slice( 0, 20 ) );
	}
	if ( touch ) for ( const a of root.querySelectorAll( 'a[href], button, .elementor-button' ) ) {
		const r = a.getBoundingClientRect();
		if ( r.width && r.height && ( r.height < 44 || r.width < 44 ) && ! a.closest( '.swiper-slide-duplicate' ) ) add( secOf( a ), 'tap target ' + Math.round( r.width ) + 'x' + Math.round( r.height ) + ' ' + a.textContent.trim().slice( 0, 20 ) );
	}
	for ( const img of root.querySelectorAll( 'img' ) ) {
		const r = img.getBoundingClientRect();
		if ( img.complete && img.naturalWidth && r.width < 2 && img.offsetParent !== null ) add( secOf( img ), 'collapsed image ' + img.src.split( '/' ).pop() );
	}
	for ( const b of root.querySelectorAll( '.elementor-button-text, button' ) ) {
		const r = b.getBoundingClientRect(); const lh = parseFloat( getComputedStyle( b ).lineHeight ) || 20;
		if ( r.height > lh * 1.6 ) add( secOf( b ), 'button text wraps ' + b.textContent.trim().slice( 0, 20 ) );
	}
	for ( const o of root.querySelectorAll( '.ir-overlay' ) ) {
		const orr = o.getBoundingClientRect();
		for ( const c of o.children ) { const cr = c.getBoundingClientRect(); if ( cr.width && ( cr.right > orr.right + 2 || cr.bottom > orr.bottom + 2 ) ) add( secOf( o ), 'overlay layer escapes ' + Math.round( cr.right - orr.right ) + '/' + Math.round( cr.bottom - orr.bottom ) + 'px' ); }
	}
	return { vw, pageOverflowX: document.documentElement.scrollWidth - vw, height: document.documentElement.scrollHeight, heights: secs.map( ( s, i ) => 's' + i + ':' + Math.round( s.getBoundingClientRect().height ) ).join( ' ' ), issues: out };
})()
