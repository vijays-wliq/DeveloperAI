/**
 * Figma match score: measures how closely a rendered page matches the Figma frame.
 * Target-agnostic (HTML, Elementor, Gutenberg, Divi, Bricks…): it compares the DOM, not markup.
 *
 * Usage (browser pane, viewport = Figma frame width, page scrolled to top, fonts loaded):
 *   window.__irExpect = <contents of <name>.expect.json>;   // or embedded by ir-to-html
 *   <this file>;  then  await window.__irScore({ sections: ['s2'], top: 15 })
 *
 * For every Figma text / button / image it finds the matching element and checks:
 *   position (x, y relative to the section's own anchor, so one shifted section doesn't fail the
 *   rest), the tight text box (width/height → catches different line wrapping), font size,
 *   weight, line height, family, colour; buttons: box and background; images: size.
 * Tolerances: position ±4px pass / ±8 warn; size ±4 / ±8 (or 2%); font size ±0.5; weight exact;
 * line height ±1; colour ±6 per channel. Warn counts half. Missing element = all its checks fail.
 * Also: content (page text = Figma text) and a score per category — structure (element present),
 * content, typography, spacing (position + box), buttons, images. Content is reported, not part of
 * the overall score (keeps the score calibrated).
 * Every issue carries sev (critical / major / minor), cat and rule (a text-free pattern id used to
 * track recurring defects across projects).
 * Returns { score, categories, counts, sections: [{id, name, score, found, total}], issues: [...worst first] }.
 */
( function () {
	'use strict';
	const norm = ( s ) => String( s || '' ).replace( /\s+/g, ' ' ).replace( /[’‘]/g, "'" ).replace( /[“”]/g, '"' ).trim();
	const rgb = ( s ) => { const m = /rgba?\(([^)]+)\)/.exec( s || '' ); if ( ! m ) { return null; } const p = m[ 1 ].split( /[ ,/]+/ ).filter( Boolean ).map( Number ); return { r: p[ 0 ], g: p[ 1 ], b: p[ 2 ], a: p.length > 3 ? p[ 3 ] : 1 }; };
	const hexRgb = ( v ) => {
		if ( ! v ) { return null; }
		if ( v[ 0 ] === '#' ) { return { r: parseInt( v.slice( 1, 3 ), 16 ), g: parseInt( v.slice( 3, 5 ), 16 ), b: parseInt( v.slice( 5, 7 ), 16 ), a: 1 }; }
		return rgb( v );
	};
	const colourDelta = ( a, b ) => ( a && b ? Math.max( Math.abs( a.r - b.r ), Math.abs( a.g - b.g ), Math.abs( a.b - b.b ), Math.round( Math.abs( ( a.a ?? 1 ) - ( b.a ?? 1 ) ) * 255 ) ) : 999 );
	const median = ( v ) => { const s = [ ...v ].sort( ( a, b ) => a - b ); return s.length ? s[ Math.floor( s.length / 2 ) ] : 0; };

	function textBox( el ) {
		const range = document.createRange();
		range.selectNodeContents( el );
		const rects = [ ...range.getClientRects() ].filter( ( r ) => r.width > 0 && r.height > 0 );
		if ( ! rects.length ) { return el.getBoundingClientRect(); }
		const x = Math.min( ...rects.map( ( r ) => r.left ) ), y = Math.min( ...rects.map( ( r ) => r.top ) );
		return { left: x, top: y, width: Math.max( ...rects.map( ( r ) => r.right ) ) - x, height: Math.max( ...rects.map( ( r ) => r.bottom ) ) - y };
	}

	// Leaf-most visible elements that own text.
	function textElements() {
		const out = [];
		for ( const el of document.querySelectorAll( 'body *' ) ) {
			if ( /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|svg|path)$/i.test( el.tagName ) ) { continue; }
			const own = [ ...el.childNodes ].some( ( n ) => n.nodeType === 3 && n.textContent.trim() );
			if ( ! own ) { continue; }
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle( el );
			if ( r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 ) { continue; }
			out.push( { el, text: norm( el.innerText || el.textContent ) } );
		}
		return out;
	}

	function find( pool, used, t, expectAbs ) {
		const key = norm( t ).toLowerCase();
		const cands = pool.filter( ( p ) => ! used.has( p.el ) && p.text.toLowerCase().length >= 2 && ( p.text.toLowerCase().startsWith( key.slice( 0, 24 ) ) || key.startsWith( p.text.toLowerCase().slice( 0, 24 ) ) ) );
		if ( ! cands.length ) { return null; }
		// Prefer the one closest to where Figma has it (handles repeated labels like "Contact Us").
		cands.sort( ( a, b ) => {
			const ra = a.el.getBoundingClientRect(), rb = b.el.getBoundingClientRect();
			const da = Math.abs( ra.top + scrollY - expectAbs.y ) + Math.abs( ra.left + scrollX - expectAbs.x );
			const db = Math.abs( rb.top + scrollY - expectAbs.y ) + Math.abs( rb.left + scrollX - expectAbs.x );
			return da - db;
		} );
		return cands[ 0 ];
	}

	window.__irScore = async function ( opts = {} ) {
		const E = opts.expect || window.__irExpect;
		if ( ! E ) { throw new Error( 'Set window.__irExpect to the <name>.expect.json contents first' ); }
		if ( document.fonts && document.fonts.ready ) { await document.fonts.ready; }
		const pool = textElements();
		const used = new Set();
		// Images: <img>/<picture>/<video> plus any element painting a CSS background image (sections, Elementor containers, Divi backgrounds).
		// Images include CSS background images (section / card backgrounds are not <img> in Elementor).
		const imgs = [ ...document.querySelectorAll( 'img, picture, video' ), ...[ ...document.querySelectorAll( 'body *' ) ].filter( ( e ) => /url\(/.test( getComputedStyle( e ).backgroundImage ) && e.getBoundingClientRect().width > 40 ) ];
		for ( const el of document.querySelectorAll( 'body *' ) ) { if ( getComputedStyle( el ).backgroundImage.includes( 'url(' ) ) { imgs.push( el ); } }
		const issues = [];
		const sections = [];
		let pts = 0, max = 0;
		const grade = ( ok, warn ) => ( ok ? 1 : warn ? 0.5 : 0 );
		const cat = {};
		const addCat = ( k, g ) => { const c = ( cat[ k ] ||= { p: 0, m: 0 } ); c.p += g; c.m += 1; };
		const PROP = { x: [ 'spacing', 'x' ], y: [ 'spacing', 'y' ], w: [ 'spacing', 'width' ], h: [ 'spacing', 'height' ], fs: [ 'typography', 'font-size' ], fw: [ 'typography', 'font-weight' ], lh: [ 'typography', 'line-height' ], ff: [ 'typography', 'font-family' ], c: [ 'typography', 'colour' ], bg: [ 'buttons', 'background' ] };
		const catOf = ( k, p ) => ( k === 'btn' && p !== 'x' && p !== 'y' ? 'buttons' : PROP[ p ][ 0 ] );
		const sevOf = ( g ) => ( g === 0 ? 'major' : 'minor' );
		const widthNote = Math.abs( innerWidth - E.width ) > 2 ? `viewport ${ innerWidth }px ≠ frame ${ E.width }px — resize first` : null;

		for ( const s of E.sections ) {
			if ( opts.sections && ! opts.sections.includes( s.id ) ) { continue; }
			let sp = 0, sm = 0, found = 0;
			const rows = [];
			// Pass 1: locate elements, collect vertical offsets for the section anchor.
			for ( const c of s.checks.filter( ( x ) => x.k !== 'img' && x.k !== 'icon' ) ) {
				const abs = { x: s.x + c.x, y: s.y + c.y };
				const hit = find( pool, used, c.t, abs );
				if ( hit ) { used.add( hit.el ); }
				rows.push( { c, abs, hit } );
			}
			const dys = rows.filter( ( r ) => r.hit ).map( ( r ) => ( r.c.k === 'btn' ? ( r.hit.el.closest( 'a, button, .elementor-button, .wp-block-button__link, .et_pb_button' ) || r.hit.el ) : r.hit.el ) ).map( ( el, i ) => {
				const r = rows.filter( ( x ) => x.hit )[ i ];
				const b = r.c.k === 'btn' ? el.getBoundingClientRect() : textBox( el );
				return b.top + scrollY - r.abs.y;
			} );
			const anchor = median( dys );

			for ( const r of rows ) {
				const c = r.c;
				const props = c.k === 'btn' ? [ 'x', 'y', 'w', 'h', 'fs', 'fw', 'c', 'bg' ] : [ 'x', 'y', 'w', 'h', 'fs', 'fw', 'lh', 'ff', 'c' ];
				if ( ! r.hit ) {
					sm += props.length; max += props.length;
					addCat( 'structure', 0 );
					for ( const p of props ) { addCat( catOf( c.k, p ), 0 ); }
					issues.push( { section: s.id, k: c.k, t: c.t, issue: 'not found', weight: props.length, sev: c.k === 'btn' || c.fs >= 24 ? 'critical' : 'major', cat: 'structure', rule: `structure.missing-${ c.k === 'btn' ? 'button' : c.fs >= 24 ? 'heading' : 'text' }` } );
					continue;
				}
				found++;
				addCat( 'structure', 1 );
				// Content: Figma keeps the first 48 characters, so longer texts compare as a prefix.
				const want = norm( c.t ).toLowerCase(), have = norm( r.hit.text ).toLowerCase();
				const same = String( c.t ).length >= 48 ? have.startsWith( want ) : have === want;
				addCat( 'content', same ? 1 : 0 );
				if ( ! same ) { issues.push( { section: s.id, k: c.k, t: c.t.slice( 0, 40 ), issue: `text differs: page has "${ norm( r.hit.text ).slice( 0, 60 ) }"`, weight: 0.5, sev: 'major', cat: 'content', rule: 'content.text-differs' } ); }
				const target = c.k === 'btn' ? ( r.hit.el.closest( 'a, button, .elementor-button, .wp-block-button__link, .et_pb_button' ) || r.hit.el ) : r.hit.el;
				// Fixed-width Figma text box (ar = HEIGHT / NONE): compare the element box, not the text run
				// (a 612px box holding a short heading is 612px wide in Figma, its text is not).
				const b = c.k === 'btn' ? target.getBoundingClientRect() : c.ar ? ( () => { const e = r.hit.el.getBoundingClientRect(), t = textBox( r.hit.el ); return { left: e.left, top: t.top, width: e.width, height: t.height }; } )() : textBox( r.hit.el );
				const cs = getComputedStyle( r.hit.el );
				const got = {
					x: b.left + scrollX - r.abs.x, y: b.top + scrollY - anchor - r.abs.y,
					w: b.width - c.w, h: c.h ? b.height - c.h : 0,
				};
				const checks = {
					x: grade( Math.abs( got.x ) <= 4, Math.abs( got.x ) <= 8 ),
					y: grade( Math.abs( got.y ) <= 4, Math.abs( got.y ) <= 8 ),
					w: grade( Math.abs( got.w ) <= Math.max( 4, c.w * 0.02 ), Math.abs( got.w ) <= Math.max( 8, c.w * 0.05 ) ),
					h: grade( Math.abs( got.h ) <= 4, Math.abs( got.h ) <= 8 ),
					fs: grade( Math.abs( parseFloat( cs.fontSize ) - c.fs ) <= 0.5, Math.abs( parseFloat( cs.fontSize ) - c.fs ) <= 1.5 ),
					fw: grade( String( cs.fontWeight ) === String( c.fw ), Math.abs( cs.fontWeight - c.fw ) <= 100 ),
					lh: c.lh ? grade( Math.abs( parseFloat( cs.lineHeight ) - c.lh ) <= 1, Math.abs( parseFloat( cs.lineHeight ) - c.lh ) <= 3 ) : 1,
					ff: grade( cs.fontFamily.toLowerCase().includes( String( c.ff || '' ).replace( / Variable$/, '' ).toLowerCase() ), false ),
					c: c.c ? grade( colourDelta( rgb( cs.color ), hexRgb( c.c ) ) <= 6, colourDelta( rgb( cs.color ), hexRgb( c.c ) ) <= 20 ) : 1,
					bg: c.bg ? grade( colourDelta( rgb( getComputedStyle( target ).backgroundColor ), hexRgb( c.bg ) ) <= 6, false ) : 1,
				};
				for ( const p of props ) {
					sp += checks[ p ]; sm += 1; pts += checks[ p ]; max += 1;
					addCat( catOf( c.k, p ), checks[ p ] );
					if ( checks[ p ] < 1 ) {
						const detail = { x: `x ${ got.x.toFixed( 0 ) }px`, y: `y ${ got.y.toFixed( 0 ) }px`, w: `width ${ got.w.toFixed( 0 ) }px`, h: `height ${ got.h.toFixed( 0 ) }px (line wrap?)`, fs: `font-size ${ cs.fontSize } vs ${ c.fs }px`, fw: `weight ${ cs.fontWeight } vs ${ c.fw }`, lh: `line-height ${ cs.lineHeight } vs ${ c.lh }px`, ff: `family ${ cs.fontFamily.split( ',' )[ 0 ] } vs ${ c.ff }`, c: `colour ${ cs.color } vs ${ c.c }`, bg: `background ${ getComputedStyle( target ).backgroundColor } vs ${ c.bg }` }[ p ];
						issues.push( { section: s.id, k: c.k, t: c.t.slice( 0, 40 ), issue: detail, weight: 1 - checks[ p ], sev: sevOf( checks[ p ] ), cat: catOf( c.k, p ), rule: `${ catOf( c.k, p ) }.${ PROP[ p ][ 1 ] }` } );
					}
				}
				sp += 0; sp = Math.max( 0, sp );
			}
			// Icons (vector-only Figma nodes 8–120px): an <img>/<svg>/<i> of similar size near the spot.
			// Matched by position + size, never by the layer name (names like "Group 312" are not text).
			for ( const c of s.checks.filter( ( x ) => x.k === 'icon' ) ) {
				const ex = s.x + c.x + c.w / 2, ey = s.y + c.y + anchor + c.h / 2;
				let best = null, bd = Infinity;
				for ( const el of document.querySelectorAll( 'img, svg, i[class*="icon"], .elementor-icon' ) ) {
					if ( el.closest( 'svg' ) && el.tagName.toLowerCase() !== 'svg' ) continue;
					const r = el.getBoundingClientRect();
					if ( r.width < 4 || r.width > 160 || r.height > 160 ) continue;
					const d = Math.hypot( r.left + scrollX + r.width / 2 - ex, r.top + scrollY + r.height / 2 - ey );
					if ( d < bd ) { bd = d; best = r; }
				}
				const sizeOk = best && Math.abs( best.width - c.w ) <= Math.max( 4, c.w * 0.25 ) && Math.abs( best.height - c.h ) <= Math.max( 4, c.h * 0.25 );
				let g = best && bd <= 12 && sizeOk ? 1 : best && bd <= 40 ? 0.5 : 0;
				// Built as part of a larger <img> (an icon row, a star rating, pins on a map): present.
				if ( g < 1 ) {
					const inImg = [ ...document.querySelectorAll( 'img, svg, picture' ) ].some( ( el ) => { const r = el.getBoundingClientRect(); const L = r.left + scrollX, T = r.top + scrollY; return r.width > c.w * 1.5 && r.width <= 1300 && r.height <= 900 && ex >= L && ex <= L + r.width && ey >= T && ey <= T + r.height; } );
					if ( inImg ) g = 1;
				}
				sp += g; sm += 1; pts += g; max += 1;
				addCat( 'structure', bd <= 40 ? 1 : 0 ); addCat( 'images', g );
				if ( g === 0 ) issues.push( { section: s.id, k: 'icon', t: c.t, issue: 'no icon at this position', weight: 1, sev: 'major', cat: 'structure', rule: 'structure.missing-icon' } );
				else if ( g < 1 ) issues.push( { section: s.id, k: 'icon', t: c.t, issue: `icon ${ Math.round( bd ) }px off${ sizeOk ? '' : ` (size ${ Math.round( best.width ) }×${ Math.round( best.height ) } vs ${ c.w }×${ c.h })` }`, weight: 0.5, sev: 'minor', cat: 'images', rule: 'images.icon-position' } );
			}
			// Images: nearest element of similar size after the anchor.
			for ( const c of s.checks.filter( ( x ) => x.k === 'img' ) ) {
				const ex = s.x + c.x, ey = s.y + c.y + anchor;
				let best = null, bd = Infinity, posD = Infinity;
				for ( const im of imgs ) {
					const r = im.getBoundingClientRect();
					if ( ! r.width ) { continue; }
					const d = Math.abs( r.left + scrollX - ex ) + Math.abs( r.top + scrollY - ey ) + Math.abs( r.width - c.w ) + Math.abs( r.height - c.h );
					if ( d < bd ) { bd = d; best = r; posD = Math.abs( r.left + scrollX - ex ) + Math.abs( r.top + scrollY - ey ); }
				}
				const ok = best && Math.abs( best.width - c.w ) <= Math.max( 4, c.w * 0.02 ) && Math.abs( best.height - c.h ) <= Math.max( 4, c.h * 0.02 );
				const warn = best && Math.abs( best.width - c.w ) <= c.w * 0.06 && Math.abs( best.height - c.h ) <= c.h * 0.06;
				const g = grade( ok, warn );
				sp += g; sm += 1; pts += g; max += 1;
				const present = !! best && posD <= 60;
				addCat( 'structure', present ? 1 : 0 ); addCat( 'images', g );
				if ( ! present ) { issues.push( { section: s.id, k: 'img', t: `${ c.w }×${ c.h } image`, issue: 'no image at this position', weight: 1, sev: c.w * c.h > 90000 ? 'critical' : 'major', cat: 'structure', rule: 'structure.missing-image' } ); }
				else if ( g < 1 ) { issues.push( { section: s.id, k: 'img', t: `${ c.w }×${ c.h } image`, issue: `size ${ Math.round( best.width ) }×${ Math.round( best.height ) }`, weight: 1 - g, sev: sevOf( g ), cat: 'images', rule: 'images.size' } ); }
			}
			sections.push( { id: s.id, name: s.name, score: sm ? Math.round( ( sp / sm ) * 1000 ) / 10 : null, found, total: s.checks.length, anchorShift: Math.round( anchor ) } );
		}
		const pageH = document.documentElement.scrollHeight;
		const categories = {};
		for ( const k of [ 'structure', 'content', 'typography', 'spacing', 'buttons', 'images' ] ) { categories[ k ] = cat[ k ] ? Math.round( ( cat[ k ].p / cat[ k ].m ) * 1000 ) / 10 : null; }
		const counts = { critical: 0, major: 0, minor: 0 };
		for ( const i of issues ) { counts[ i.sev ]++; }
		return {
			score: max ? Math.round( ( pts / max ) * 1000 ) / 10 : null,
			categories, counts,
			viewport: innerWidth, note: widthNote,
			pageHeight: `${ pageH } vs Figma ${ E.height } (${ ( ( pageH / E.height - 1 ) * 100 ).toFixed( 1 ) }%)`,
			sections,
			issues: issues.sort( ( a, b ) => b.weight - a.weight ).slice( 0, opts.top || 25 ),
		};
	};
}() );
