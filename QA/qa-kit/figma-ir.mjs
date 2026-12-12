#!/usr/bin/env node
// Figma node JSON -> builder-neutral design IR, raw token buckets, QA expectations, asset list.
//
//   node figma-ir.mjs <figma-nodes.json> --frame <node-id> --out <dir> [--name home]
//
// <figma-nodes.json> is the response of GET /v1/files/:key/nodes?ids=<frame> (Figma REST, the
// Figma MCP, or Composio FIGMA_GET_FILE_NODES), or a whole-file response (GET /v1/files/:key).
//
// Writes to <dir>:
//   <name>.ir.json       sections -> layout tree (stacks, text, image, vector, button, divider,
//                        shape, overlay), backgrounds, repeat groups. Every target emitter reads this.
//   <name>.ir.md         readable outline of the same tree, for planning and review
//   <name>.tokens-raw.json  colour / type / spacing / radius / shadow buckets with use counts
//                        (normalise with tokens.mjs)
//   <name>.expect.json   per-section QA expectations for scripts/browser/match-score.js
//   <name>.assets.json   nodes to export: images (PNG 2x -> WebP) and vectors (SVG)
//
// Auto layout is read as-is. Absolutely positioned groups are converted to flex rows/columns by
// recursive XY-cut (split by whitespace bands, alternating axis). Overlaps that can't be cut stay
// "overlay" (absolute positions) and are reported, so a human decides.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
if (!args[0] || !opt('--frame') || !opt('--out')) {
  console.error('Usage: node figma-ir.mjs <figma-nodes.json> --frame <node-id> --out <dir> [--name home]');
  process.exit(1);
}
const FRAME_ID = opt('--frame');
const OUT = opt('--out');
const NAME = opt('--name', 'page');

const raw = JSON.parse(fs.readFileSync(args[0], 'utf8'));
// --frame may also be any node INSIDE an exported frame (a mega-menu panel group inside a component
// variant): it is found in any node entry and wrapped in a frame, so the free-positioned group is
// laid out as ONE section (rows / columns), not split into one section per element.
let nodeEntry = raw.nodes?.[FRAME_ID];
let frame = nodeEntry?.document || findNode(raw.document, FRAME_ID);
if (!frame) for (const e of Object.values(raw.nodes || {})) { const n = findNode(e.document, FRAME_ID); if (n) { nodeEntry = e; frame = n; break; } }
if (frame && frame.type === 'GROUP') frame = { id: `${frame.id}#frame`, type: 'FRAME', name: frame.name, visible: true, absoluteBoundingBox: frame.absoluteBoundingBox, fills: [], children: [frame] };
if (!frame) { console.error(`Frame ${FRAME_ID} not found`); process.exit(1); }
const STYLES = { ...(raw.styles || {}), ...(nodeEntry?.styles || {}) };
const COMPONENTS = { ...(raw.components || {}), ...(nodeEntry?.components || {}) };

function findNode(n, id) {
  if (!n) return null;
  if (n.id === id) return n;
  for (const c of n.children || []) { const f = findNode(c, id); if (f) return f; }
  return null;
}

// ---- small helpers -----------------------------------------------------------------------
const r1 = (v) => Math.round(v * 10) / 10;
const box = (n) => n.absoluteBoundingBox || { x: 0, y: 0, width: 0, height: 0 };
// Hidden layers, fully transparent layers and degenerate (sub-pixel) shapes don't render.
const visible = (n) => {
  if (n.visible === false || n.opacity === 0) return false;
  const b = n.absoluteBoundingBox;
  if (b && n.type !== 'LINE' && n.type !== 'TEXT' && (b.width < 1 || b.height < 1) && !(n.type === 'RECTANGLE' && Math.max(b.width, b.height) >= 1)) return false;
  return true;
};
const hex2 = (v) => Math.round(v * 255).toString(16).padStart(2, '0');
function colour(c, opacity = 1) {
  const a = (c.a ?? 1) * opacity;
  const hex = `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`.toUpperCase();
  return a >= 0.995 ? hex : `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${+a.toFixed(2)})`;
}
const visibleFills = (n) => (n.fills || []).filter((f) => f.visible !== false && (f.opacity ?? 1) > 0);
// Fill opacity and layer opacity both fold into the colour (a 10% white card is rgba(255,255,255,0.1)).
const solidFill = (n) => { const f = visibleFills(n).find((x) => x.type === 'SOLID'); return f ? colour(f.color, (f.opacity ?? 1) * (n.opacity ?? 1)) : null; };
const imageFill = (n) => visibleFills(n).find((f) => f.type === 'IMAGE');
const gradientFill = (n) => {
  const f = visibleFills(n).find((x) => x.type.startsWith('GRADIENT_'));
  if (!f) return null;
  const [p0, p1] = f.gradientHandlePositions || [{ x: 0, y: 0 }, { x: 0, y: 1 }];
  const angle = Math.round((Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI + 90);
  return { type: f.type.replace('GRADIENT_', '').toLowerCase(), angle, stops: f.gradientStops.map((s) => ({ colour: colour(s.color, f.opacity ?? 1), at: Math.round(s.position * 100) })) };
};
const styleName = (n, kind) => (n.styles?.[kind] && STYLES[n.styles[kind]]?.name) || null;
const strokeOf = (n) => {
  const s = (n.strokes || []).find((x) => x.visible !== false && x.type === 'SOLID');
  // Layer opacity folds into the stroke colour too (a 30% white outline is rgba(255,255,255,0.3)).
  return s && n.strokeWeight ? { width: n.strokeWeight, colour: colour(s.color, (s.opacity ?? 1) * (n.opacity ?? 1)), style: n.strokeDashes?.length ? 'dashed' : 'solid', align: n.strokeAlign } : null;
};
const radiusOf = (n) => n.rectangleCornerRadii ? (new Set(n.rectangleCornerRadii).size === 1 ? n.rectangleCornerRadii[0] : n.rectangleCornerRadii) : (n.cornerRadius || 0);
const shadowsOf = (n) => (n.effects || []).filter((e) => e.visible !== false && /SHADOW/.test(e.type)).map((e) => ({
  inset: e.type === 'INNER_SHADOW', x: e.offset.x, y: e.offset.y, blur: e.radius, spread: e.spread || 0, colour: colour(e.color),
}));

const VECTOR_TYPES = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'ELLIPSE', 'REGULAR_POLYGON', 'LINE', 'POLYGON']);
const CONTAINER_TYPES = new Set(['FRAME', 'GROUP', 'INSTANCE', 'COMPONENT', 'COMPONENT_SET', 'SECTION']);
const SURFACE_TYPES = new Set(['RECTANGLE', 'FRAME', 'INSTANCE', 'COMPONENT']);
function onlyVectors(n) {
  if (!visible(n)) return true;
  if (n.type === 'TEXT') return false;
  if (imageFill(n)) return false;
  if (VECTOR_TYPES.has(n.type)) return true;
  if (n.type === 'RECTANGLE') return !imageFill(n);
  if (CONTAINER_TYPES.has(n.type)) return (n.children || []).every(onlyVectors);
  return false;
}
function countVisible(n, pred) { let c = 0; (function w(x) { if (!visible(x)) return; if (pred(x)) c++; (x.children || []).forEach(w); })(n); return c; }
function textsIn(n) { const t = []; (function w(x) { if (!visible(x)) return; if (x.type === 'TEXT') t.push(x); (x.children || []).forEach(w); })(n); return t; }

// ---- token buckets ------------------------------------------------------------------------
const buckets = { colours: {}, type: {}, spacing: {}, radius: {}, shadow: {}, fontFamilies: {} };
const bump = (b, k, extra = {}) => { const e = (b[k] ||= { count: 0, ...extra }); e.count++; for (const [kk, v] of Object.entries(extra)) if (Array.isArray(v)) e[kk] = [...new Set([...(e[kk] || []), ...v])]; return e; };
const addColour = (c, role, name) => c && bump(buckets.colours, c, { roles: [role], names: name ? [name] : [] });
const addSpace = (v) => { if (v > 0.5) bump(buckets.spacing, String(Math.round(v))); };

// ---- classification -----------------------------------------------------------------------
let seq = 0;
const uid = (p) => `${p}${++seq}`;
const assets = [];
function addAsset(n, kind, hint) {
  const b = box(n);
  // Large vector artwork (backgrounds, illustrations) exports as a raster: Figma's SVG export
  // embeds photos and thousands of paths (2-16 MB files). PNG x2 -> WebP keeps transparency.
  if (kind === 'vector' && b.width * b.height > 160000) kind = 'image';
  const base = (hint || n.name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'asset';
  // Final file name after export + optimise (raster -> WebP). Rename to an SEO name at the
  // asset review; the IR and emitters only use this key.
  const file = `${kind === 'vector' ? 'icon-' : ''}${base}-${n.id.replace(/[^0-9a-z]/gi, '-').toLowerCase()}.${kind === 'vector' ? 'svg' : 'webp'}`;
  const a = { node: n.id, kind, format: kind === 'vector' ? 'svg' : 'png', scale: kind === 'vector' ? 1 : 2, name: hint || n.name, file, width: r1(b.width), height: r1(b.height) };
  assets.push(a);
  return a;
}

function textNode(n) {
  const s = n.style || {};
  const colourVal = solidFill(n);
  const tStyle = styleName(n, 'text');
  addColour(colourVal, 'text', styleName(n, 'fill'));
  const key = `${s.fontFamily}|${s.fontWeight}|${s.fontSize}|${Math.round(s.lineHeightPx || 0)}|${r1(s.letterSpacing || 0)}|${s.textCase || ''}`;
  bump(buckets.type, key, { names: tStyle ? [tStyle] : [], samples: [] }).samples.length < 2 && buckets.type[key].samples.push(n.characters.slice(0, 40));
  bump(buckets.fontFamilies, s.fontFamily, { weights: [s.fontWeight] });
  const b = box(n);
  const mixed = (n.characterStyleOverrides || []).some((x) => x) ? Object.values(n.styleOverrideTable || {}).map((o) => ({ fontWeight: o.fontWeight, fill: o.fills?.[0]?.color ? colour(o.fills[0].color) : undefined, textDecoration: o.textDecoration })) : null;
  // Styled runs (a bold phrase inside a paragraph): [{ text, weight?, decoration?, colour? }].
  // characterStyleOverrides holds one override id per character (0 / missing = base style).
  let runs = null;
  if (mixed) {
    const ov = n.characterStyleOverrides || [], tbl = n.styleOverrideTable || {};
    runs = [];
    for (let i = 0; i < n.characters.length; i++) {
      const k = ov[i] || 0, o = k ? tbl[k] || {} : {};
      const st = { weight: o.fontWeight && o.fontWeight !== s.fontWeight ? o.fontWeight : undefined, decoration: o.textDecoration && o.textDecoration !== 'NONE' ? o.textDecoration.toLowerCase() : undefined, colour: o.fills?.[0]?.color ? colour(o.fills[0].color, o.fills[0].opacity ?? 1) : undefined };
      const last = runs[runs.length - 1];
      if (last && last.weight === st.weight && last.decoration === st.decoration && last.colour === st.colour) last.text += n.characters[i];
      else runs.push({ text: n.characters[i], ...st });
    }
    if (runs.every((r) => !r.weight && !r.decoration && !r.colour)) runs = null;
  }
  return {
    id: uid('t'), kind: 'text', figma: n.id, text: n.characters, styleName: tStyle, colourName: styleName(n, 'fill'),
    font: { family: s.fontFamily, weight: s.fontWeight, size: s.fontSize, lineHeight: s.lineHeightUnit === 'INTRINSIC_%' ? null : r1(s.lineHeightPx), letterSpacing: r1(s.letterSpacing || 0), case: s.textCase || null, italic: !!s.italic, decoration: s.textDecoration || null },
    colour: colourVal, align: (s.textAlignHorizontal || 'LEFT').toLowerCase(), shadow: shadowsOf(n)[0] || null,
    w: r1(b.width), h: r1(b.height), autoResize: s.textAutoResize || null, mixed, ...(runs ? { runs } : {}),
    // Rotated text (vertical labels): degrees, same sign as CSS rotate() (Figma -PI/2 = reads
    // bottom-to-top = CSS -90deg). w/h above are the rotated bounding box.
    ...(Math.abs(n.rotation || 0) > 0.01 ? { rotate: Math.round((n.rotation * 180) / Math.PI) } : {}),
  };
}

// Input field mock: an outlined box with no fill + one placeholder text + a small filled square
// (submit) of the box's height, e.g. a newsletter "Enter Email [→]". Not a button.
function fieldParts(n) {
  if (!CONTAINER_TYPES.has(n.type) || !visible(n)) return null;
  const b = box(n);
  if (b.height > 90 || b.height < 30 || b.width < 150) return null;
  const kids = (n.children || []).filter(visible);
  const frame = kids.find((c) => SURFACE_TYPES.has(c.type) && strokeOf(c) && !solidFill(c) && box(c).width >= b.width * 0.95 && box(c).height >= b.height * 0.95);
  const text = kids.find((c) => c.type === 'TEXT');
  const submit = kids.find((c) => c !== frame && c.type !== 'TEXT' && solidFill(c) && box(c).height >= b.height * 0.9 && box(c).width <= box(c).height * 1.3);
  return frame && text && submit && kids.length === 3 ? { frame, text, submit } : null;
}
function fieldNode(n, p) {
  const b = box(n), tb = box(p.text), sb = box(p.submit);
  let icon = null;
  (function seek(x) { for (const c of x.children || []) { if (icon || !visible(c)) continue; if (onlyVectors(c) && box(c).width < sb.width) { icon = c; return; } seek(c); } })(p.submit);
  const iconAsset = icon ? addAsset(icon, 'vector', `icon-${n.name}-submit`) : null;
  const bg = solidFill(p.submit); addColour(bg, 'button');
  return {
    id: uid('f'), kind: 'field', figma: n.id, name: n.name, placeholder: textNode(p.text), border: strokeOf(p.frame), radius: radiusOf(p.frame),
    padding: [0, 0, 0, r1(tb.x - b.x)], w: r1(b.width), h: r1(b.height),
    submit: { background: bg, border: strokeOf(p.submit), w: r1(sb.width), h: r1(sb.height), icon: iconAsset ? { asset: iconAsset.node, w: r1(box(icon).width), h: r1(box(icon).height) } : null, ...hoverOf(p.submit) },
  };
}

function isButton(n) {
  if (!CONTAINER_TYPES.has(n.type) || !visible(n)) return false;
  const b = box(n);
  if (b.height > 90 || b.height < 20 || b.width > 600) return false;
  const texts = textsIn(n);
  if (texts.length !== 1 || texts[0].characters.length > 40) return false;
  const others = countVisible(n, (x) => x.type !== 'TEXT' && !CONTAINER_TYPES.has(x.type) && !VECTOR_TYPES.has(x.type) && !(x.type === 'RECTANGLE' && !imageFill(x)));
  if (others) return false;
  const hasSurface = solidFill(n) || strokeOf(n) || (n.children || []).some((c) => c.type === 'RECTANGLE' && (solidFill(c) || strokeOf(c)) && box(c).width >= b.width * 0.9);
  const nameHit = /button|btn|cta/i.test(n.name) || (n.componentId && /button|btn|cta/i.test(COMPONENTS[n.componentId]?.name || ''));
  return !!(hasSurface || nameHit);
}

function buttonNode(n) {
  const b = box(n);
  const t = textsIn(n)[0];
  const tb = box(t);
  // The surface (fill / outline) can be the button itself, a rectangle, or a frame inside it
  // (outline buttons: the border sits on an inner frame). Missing it made outline buttons fall
  // back to the theme's default button colour.
  const surface = (solidFill(n) || strokeOf(n)) ? n : (n.children || []).find((c) => SURFACE_TYPES.has(c.type) && visible(c) && (solidFill(c) || strokeOf(c)) && box(c).width >= b.width * 0.9) || n;
  // The icon may sit beside the label inside a wrapper frame: search all descendants.
  let icon = null;
  (function seek(x) {
    for (const c of x.children || []) {
      // Skip the surface itself only when it is a plain shape; an outline frame holds label + icon.
      if (icon || !visible(c) || (c === surface && !(c.children || []).length) || c.type === 'TEXT') continue;
      if (onlyVectors(c) && box(c).width < b.width * 0.5 && !(c.type === 'RECTANGLE' && box(c).width >= b.width * 0.9)) { icon = c; return; }
      seek(c);
    }
  })(n);
  const ib = icon ? box(icon) : null;
  const bg = solidFill(surface);
  addColour(bg, 'button', styleName(surface, 'fill'));
  const pad = n.layoutMode ? [n.paddingTop || 0, n.paddingRight || 0, n.paddingBottom || 0, n.paddingLeft || 0]
    : [r1(tb.y - b.y), r1(b.x + b.width - (ib && ib.x > tb.x ? ib.x + ib.width : tb.x + tb.width)), r1(b.y + b.height - tb.y - tb.height), r1((ib && ib.x < tb.x ? ib.x : tb.x) - b.x)];
  pad.forEach(addSpace);
  const iconAsset = icon ? addAsset(icon, 'vector', `icon-${n.name}`) : null;
  return {
    id: uid('b'), kind: 'button', figma: n.id, name: n.name, component: n.componentId ? COMPONENTS[n.componentId]?.name || null : null,
    label: textNode(t), background: bg, border: strokeOf(surface), radius: radiusOf(surface), padding: pad,
    icon: iconAsset ? { asset: iconAsset.node, position: ib.x > tb.x ? 'after' : 'before', gap: r1(ib.x > tb.x ? ib.x - tb.x - tb.width : tb.x - ib.x - ib.width), w: r1(ib.width), h: r1(ib.height) } : null,
    w: r1(b.width), h: r1(b.height), shadow: shadowsOf(surface)[0] || null,
  };
}

// ---- prototype hover (Figma interactions) ---------------------------------------------------
// Nodes with an ON_HOVER interaction (CHANGE_TO a hover variant). Variant contents are often not
// returned by the API, but the design system draws the hover effect in the default component:
// a hidden 0×0 ellipse that grows on hover = a circular colour sweep (its fill is the hover colour).
const HOVER = new Set();
const PARENT = new Map(), NODE = new Map();
(function collect(n) { NODE.set(n.id, n); if ((n.interactions || []).some((i) => i?.trigger?.type === 'ON_HOVER')) HOVER.add(n.id); (n.children || []).forEach((c) => { PARENT.set(c.id, n.id); collect(c); }); })(frame);
const hasHoverInside = (n) => HOVER.has(n.id) || (n.children || []).some(hasHoverInside);
function sweepColour(n) {
  let c = null;
  (function seek(x) { for (const k of x.children || []) { if (c) return; const b = k.absoluteBoundingBox; if (k.type === 'ELLIPSE' && b && b.width < 1 && b.height < 1) { const f = (k.fills || []).find((f) => f.type === 'SOLID' && f.visible !== false); if (f) { c = colour(f.color, f.opacity ?? 1); return; } } seek(k); } })(n);
  return c;
}
// The hover can sit on the instance while the button surface is its inner frame (outline buttons).
const hoverOf = (n, viaParent = false) => {
  const p = PARENT.get(n.id);
  const id = HOVER.has(n.id) ? n.id : viaParent && p && HOVER.has(p) && (NODE.get(p)?.children || []).filter(visible).length <= 3 ? p : null;
  return id ? { hover: { sweep: sweepColour(NODE.get(id)) } } : {};
};

// Small hoverable instance holding one icon (social link, scroll-to-top, icon button).
function iconButtonNode(n) {
  if (!HOVER.has(n.id) || !CONTAINER_TYPES.has(n.type) || textsIn(n).length) return null;
  const b = box(n);
  if (b.width > 90 || b.height > 90) return null;
  const kids = (n.children || []).filter(visible);
  // The surface can be a full-size circle OR a full-size rectangle (square tile with a border).
  // Without the rectangle case the tile itself was taken as the icon and rendered as a black square.
  const ring = kids.find((k) => (k.type === 'ELLIPSE' || k.type === 'RECTANGLE') && box(k).width >= b.width * 0.9 && box(k).height >= b.height * 0.9);
  const icon = kids.find((k) => k !== ring && !(k.type === 'ELLIPSE' && box(k).width < 1) && (onlyVectors(k) || VECTOR_TYPES.has(k.type)));
  if (!icon) return null;
  const a = addAsset(icon, 'vector', `icon-${n.name}`);
  const ib = box(icon);
  const surface = ring || n;
  return { id: uid('b'), kind: 'iconbtn', figma: n.id, name: n.name, asset: a.node, w: r1(b.width), h: r1(b.height), iconW: r1(ib.width), iconH: r1(ib.height),
    background: solidFill(surface), border: strokeOf(surface), radius: ring && ring.type === 'ELLIPSE' ? '50%' : radiusOf(surface), ...hoverOf(n) };
}

function leaf(n) {
  const b = box(n);
  if (n.type === 'TEXT') return textNode(n);
  const img = imageFill(n);
  if (img && (!n.children || !n.children.length)) {
    const a = addAsset(n, 'image');
    return { id: uid('i'), kind: 'image', figma: n.id, asset: a.node, fit: { FILL: 'cover', FIT: 'contain', CROP: 'cover', TILE: 'tile' }[img.scaleMode] || 'cover', w: r1(b.width), h: r1(b.height), radius: radiusOf(n), name: n.name };
  }
  if ((n.type === 'LINE' || (n.type === 'RECTANGLE' && (b.height <= 2 || b.width <= 2))) && !img) {
    const c = n.type === 'LINE' ? strokeOf(n)?.colour : solidFill(n);
    addColour(c, 'border');
    return { id: uid('d'), kind: 'divider', figma: n.id, orientation: b.width >= b.height ? 'horizontal' : 'vertical', colour: c, thickness: n.type === 'LINE' ? n.strokeWeight : Math.min(b.width, b.height), w: r1(b.width), h: r1(b.height) };
  }
  if (n.type === 'RECTANGLE' || n.type === 'ELLIPSE') {
    const c = solidFill(n);
    if (c && !onlyVectorsComplex(n)) {
      addColour(c, 'shape');
      return { id: uid('s'), kind: 'shape', figma: n.id, shape: n.type === 'ELLIPSE' ? 'circle' : 'rect', colour: c, border: strokeOf(n), radius: radiusOf(n), w: r1(b.width), h: r1(b.height) };
    }
  }
  // A group of hoverable icon buttons (social links) is not one flat illustration.
  if (onlyVectors(n) && !hasHoverInside(n)) {
    const a = addAsset(n, 'vector');
    return { id: uid('v'), kind: 'vector', figma: n.id, asset: a.node, role: Math.max(b.width, b.height) <= 120 ? 'icon' : 'illustration', w: r1(b.width), h: r1(b.height), name: n.name };
  }
  return null;
}
const onlyVectorsComplex = () => false;

// ---- layout: auto layout or XY-cut ---------------------------------------------------------
function backgroundLayers(n, kids) {
  const b = box(n);
  const layers = [];
  const own = [];
  const g = gradientFill(n); const sc = solidFill(n); const im = imageFill(n);
  if (sc) { own.push({ type: 'colour', colour: sc }); addColour(sc, 'background', styleName(n, 'fill')); }
  if (im) own.push({ type: 'image', asset: addAsset(n, 'image', `${n.name}-background`).node, fit: im.scaleMode === 'FIT' ? 'contain' : 'cover' });
  if (g) own.push({ ...g, kind: g.type, type: 'gradient' });
  const rest = [];
  // A plain background GROUP whose layers blend (blueprint at 40% + Multiply gradient) cannot be
  // rendered on its own: Figma exports it without what sits below, so the Multiply paints the
  // whole art dark. Open such a group into its layers so they are composited over the base colour.
  const blends = (x) => { const f = visibleFills(x)[0]; return (f?.blendMode && !['NORMAL', 'PASS_THROUGH'].includes(f.blendMode)) || (x.blendMode && !['NORMAL', 'PASS_THROUGH'].includes(x.blendMode)); };
  const flatOK = (k) => k.type === 'GROUP' && (k.opacity ?? 1) === 1 && !textsIn(k).length && (k.children || []).some((c) => visible(c) && blends(c));
  kids = kids.flatMap((k) => (flatOK(k) && box(k).width >= b.width * 0.9 && box(k).height >= b.height * 0.9 ? (k.children || []).filter(visible) : [k]));
  for (const k of kids) {
    const kb = box(k);
    const covers = kb.width >= b.width * 0.9 && kb.height >= b.height * 0.9;
    const isBg = covers && rest.length === 0 && k.type !== 'TEXT' && !hasHoverInside(k) && (k.type === 'RECTANGLE' || imageFill(k) || onlyVectors(k) || (CONTAINER_TYPES.has(k.type) && !textsIn(k).length));
    if (isBg) {
      if (imageFill(k)) layers.push({ type: 'image', asset: addAsset(k, 'image', `${n.name}-background`).node, fit: imageFill(k).scaleMode === 'FIT' ? 'contain' : 'cover', opacity: k.opacity ?? 1 });
      else if (k.type === 'RECTANGLE' && gradientFill(k)) layers.push({ ...gradientFill(k), kind: gradientFill(k).type, type: 'gradient', opacity: k.opacity ?? 1 });
      else if (k.type === 'RECTANGLE' && solidFill(k)) { const c = solidFill(k); addColour(c, 'background', styleName(k, 'fill')); layers.push({ type: layers.length ? 'overlay' : 'colour', colour: c, opacity: k.opacity ?? 1 }); }
      else layers.push({ type: 'vector', asset: addAsset(k, 'vector', `${n.name}-background-art`).node, opacity: k.opacity ?? 1 });
    } else rest.push(k);
  }
  // Record which Figma node each layer came from and its blend mode (MULTIPLY etc.), so a stack
  // that CSS can't reproduce becomes one composite image (below).
  const bgKids = kids.filter((k) => !rest.includes(k));
  layers.forEach((l, i) => { const k = bgKids[i]; if (!k) return; l.node = k.id; const kb = box(k); l.box = { x: r1(kb.x - b.x), y: r1(kb.y - b.y), w: r1(kb.width), h: r1(kb.height) }; const f = visibleFills(k)[0]; const bm = (f?.blendMode && !['NORMAL', 'PASS_THROUGH'].includes(f.blendMode) ? f.blendMode : null) || (k.blendMode && !['NORMAL', 'PASS_THROUGH'].includes(k.blendMode) ? k.blendMode : null); if (bm) l.blend = bm.toLowerCase(); if (l.type === 'gradient' && f?.gradientHandlePositions) l.grad = { kind: f.type, handles: f.gradientHandlePositions.slice(0, 3), stops: f.gradientStops.map((s) => ({ p: s.position, c: [s.color.r * 255, s.color.g * 255, s.color.b * 255, (s.color.a ?? 1) * (f.opacity ?? 1)] })) }; if (l.type === 'overlay' || l.type === 'colour') { const c = solidFill({ ...k, opacity: 1 }); if (c) l.base = c; } });
  const background = compositeIfNeeded(n, [...own, ...layers]);
  return { background, content: rest };
}

// Background stacks Elementor/CSS can't express exactly: a blend mode (Multiply darkening), or two
// image/art layers (photo + line-art outline; Elementor keeps one background image). Before, the
// second image was dropped and a Multiply gradient was painted as a normal grey layer (section came
// out lighter, not darker). Now: one composite asset = each layer rendered by Figma and merged with
// its blend mode + opacity (scripts/tools/compose-backgrounds.mjs).
function compositeIfNeeded(n, layers) {
  const pics = layers.filter((l) => l.type === 'image' || l.type === 'vector');
  const blended = layers.some((l) => l.blend);
  if (!(blended || pics.length >= 2) || layers.some((l) => l.type !== 'colour' && !l.node && l.type !== 'image')) return layers;
  const ids = new Set(pics.map((l) => l.asset));
  for (let i = assets.length - 1; i >= 0; i--) if (ids.has(assets[i].node)) assets.splice(i, 1);
  const b = box(n);
  const base = (n.name || 'section').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'section';
  const node = `${n.id}#bg`;
  const ownImg = layers.find((l) => l.type === 'image' && !l.node);
  assets.push({
    node, kind: 'composite', format: 'png', scale: 1, name: `${n.name} background`, file: `bg-${base}-${n.id.replace(/[^0-9a-z]/gi, '-').toLowerCase()}.webp`,
    width: r1(b.width), height: r1(b.height),
    // colour = the fill without layer opacity; opacity applied once when compositing.
    layers: layers.map((l) => ({ type: l.type, node: l.node || (l === ownImg ? n.id : null), colour: l.base || l.colour || null, opacity: l.opacity ?? 1, blend: l.blend || 'normal', box: l.box || { x: 0, y: 0, w: r1(b.width), h: r1(b.height) }, ...(l.grad ? { grad: l.grad } : {}) })),
  });
  return [{ type: 'image', asset: node, fit: 'cover', composite: true }];
}

function bands(items, axis) {
  const s = axis === 'y' ? 'y' : 'x', l = axis === 'y' ? 'height' : 'width';
  const sorted = [...items].sort((a, b) => a.b[s] - b.b[s]);
  const out = [];
  for (const it of sorted) {
    const cur = out[out.length - 1];
    if (cur && it.b[s] < cur.end - 1) { cur.items.push(it); cur.end = Math.max(cur.end, it.b[s] + it.b[l]); }
    else out.push({ start: it.b[s], end: it.b[s] + it.b[l], items: [it] });
  }
  return out;
}
const unionBox = (items) => {
  const x = Math.min(...items.map((i) => i.b.x)), y = Math.min(...items.map((i) => i.b.y));
  return { x, y, width: Math.max(...items.map((i) => i.b.x + i.b.width)) - x, height: Math.max(...items.map((i) => i.b.y + i.b.height)) - y };
};
const mode = (vals) => { const c = {}; vals.forEach((v) => (c[v] = (c[v] || 0) + 1)); return Number(Object.entries(c).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0); };

function stackFrom(bandList, dir, outer, warnings) {
  const s = dir === 'column' ? 'y' : 'x', l = dir === 'column' ? 'height' : 'width';
  const cs = dir === 'column' ? 'x' : 'y', cl = dir === 'column' ? 'width' : 'height';
  const gaps = bandList.slice(1).map((bd, i) => Math.round(bd.start - bandList[i].end));
  let gap = gaps.length ? mode(gaps) : 0;
  // A row whose items sit at both edges with a very wide gap is "space-between" (title left,
  // button right), not a 500px gap token.
  let between = dir === 'row' && bandList.length <= 4 && gap > 100;
  // 3+ items with UNEQUAL gaps (FAQ: title · first question at 490 · icon at the far end):
  // space-between would centre the middle item and shift it. Keep the real gaps before the middle
  // items and park only the last item at the far end (margin auto).
  const uneven = between && gaps.length >= 2 && Math.max(...gaps) - Math.min(...gaps) > 8;
  if (uneven) between = false;
  if (between || uneven) gap = 0; else addSpace(gap);
  const inner = outer;
  const children = bandList.map((bd, i) => {
    const node = bd.items.length === 1 ? bd.items[0].node : layoutItems(bd.items, unionBox(bd.items), warnings);
    const ub = unionBox(bd.items);
    const extra = i > 0 && !between ? gaps[i - 1] - gap : 0;
    if (uneven && i === bandList.length - 1) node.pushEnd = true;
    // Middle gaps as a share of the row width: exact at the design width, shrinks with the container.
    else if (uneven && i > 0) node.marginPct = +((gaps[i - 1] / inner.width) * 100).toFixed(2);
    const crossStart = r1(ub[cs] - inner[cs]), crossEnd = r1(inner[cs] + inner[cl] - ub[cs] - ub[cl]);
    const align = Math.abs(crossStart) <= 2 && Math.abs(crossEnd) <= 2 ? 'stretch' : Math.abs(crossStart - crossEnd) <= 3 ? 'center' : Math.abs(crossStart) <= 2 ? 'start' : Math.abs(crossEnd) <= 2 ? 'end' : 'start';
    return { ...node, box: { x: r1(ub.x - outer.x), y: r1(ub.y - outer.y), w: r1(ub.width), h: r1(ub.height) }, ...(extra ? { marginBefore: extra } : {}), alignSelf: align, ...(dir === 'row' ? { basis: +((ub.width / inner.width) * 100).toFixed(2) } : {}) };
  });
  const aligns = children.map((c) => c.alignSelf);
  const alignItems = aligns.every((a) => a === aligns[0]) ? aligns[0] : 'start';
  children.forEach((c) => { if (c.alignSelf === alignItems) delete c.alignSelf; });
  return { kind: 'stack', direction: dir, gap, alignItems, ...(between ? { justify: 'space-between' } : {}), children };
}

function cut(rawItems, outer, warnings) {
  const items = rawItems.map((n, z) => ({ raw: n, b: box(n), node: build(n, warnings), z }));
  return layoutItems(items.filter((it) => it.node), outer, warnings);
}

const area = (b) => b.width * b.height;
const contains = (a, b) => b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.width <= a.x + a.width + 1 && b.y + b.height <= a.y + a.height + 1;
const intersects = (a, b) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
// A loose rectangle (or image) drawn under other layers is a card/panel surface, not a sibling.
const isSurface = (n) => n && n.type === 'RECTANGLE' && (solidFill(n) || gradientFill(n) || imageFill(n) || strokeOf(n));
const relBox = (b, o) => ({ x: r1(b.x - o.x), y: r1(b.y - o.y), w: r1(b.width), h: r1(b.height) });

// Equal insets on both sides of a narrower content block = centred content, not padding.
// Keeps spacing tokens clean and the layout correct when the box resizes.
function centreInsteadOfPad(node, pad, boxW) {
  const [t, r, b, l] = pad;
  if (Math.abs(l - r) <= 2 && l > Math.max(24, boxW * 0.08) && node.direction === 'column') {
    node.alignItems = 'center';
    (node.children || []).forEach((c) => { if (c.alignSelf === 'center' || c.alignSelf === 'stretch') delete c.alignSelf; });
    const side = 0;
    return [t, side, b, side];
  }
  return pad;
}

// Items -> stack. 1) Rectangles that contain later layers become synthetic containers (card
// surfaces). 2) Decorative shapes/illustrations that overlap content become absolute decor
// layers. 3) The rest is XY-cut into column/row bands; anything uncuttable stays an overlay.
function layoutItems(itemsIn, outer, warnings) {
  let pool = itemsIn.map((it, i) => ({ ...it, z: it.z ?? i }));
  if (!pool.length) return null;
  const surfaces = pool.filter((it) => isSurface(it.raw)).sort((a, b) => area(a.b) - area(b.b));
  for (const s of surfaces) {
    if (!pool.includes(s)) continue;
    const inside = pool.filter((o) => o !== s && o.z > s.z && contains(s.b, o.b));
    if (!inside.length || area(s.b) > area(unionBox(inside)) * 12) continue;
    const ub = unionBox(inside);
    const content = layoutItems(inside, ub, warnings);
    let pad = [r1(ub.y - s.b.y), r1(s.b.x + s.b.width - ub.x - ub.width), r1(s.b.y + s.b.height - ub.y - ub.height), r1(ub.x - s.b.x)];
    // Decor (and absolute) boxes were measured against the content union; re-base them on the
    // surface, which becomes the positioned container.
    const rebase = (list) => list?.map((d) => ({ ...d, box: { ...d.box, x: r1(d.box.x + ub.x - s.b.x), y: r1(d.box.y + ub.y - s.b.y) } }));
    if (content.decor) content.decor = rebase(content.decor);
    if (content.absolute) content.absolute = rebase(content.absolute);
    // A single content block over decor: its inset inside the surface is the padding (the union
    // also contains the decor, which may be larger than the surface).
    if (content.single && content.children?.[0]?.box) {
      const cb = content.children[0].box; const ax = ub.x + cb.x; const ay = ub.y + cb.y;
      pad = [r1(ay - s.b.y), r1(s.b.x + s.b.width - ax - cb.w), r1(s.b.y + s.b.height - ay - cb.h), r1(ax - s.b.x)].map((v) => Math.max(0, v));
      content.children[0].box = { ...cb, x: r1(ax - s.b.x), y: r1(ay - s.b.y) };
    }
    delete content.single;
    if (content.kind === 'stack') pad = centreInsteadOfPad(content, pad, s.b.width);
    pad.forEach(addSpace);
    const bg = [];
    const c = solidFill(s.raw); if (c) { bg.push({ type: 'colour', colour: c }); addColour(c, 'background', styleName(s.raw, 'fill')); }
    const g = gradientFill(s.raw); if (g) bg.push({ ...g, kind: g.type, type: 'gradient' });
    if (imageFill(s.raw)) bg.push({ type: 'image', asset: addAsset(s.raw, 'image', `${s.raw.name}-background`).node, fit: 'cover' });
    const rad = radiusOf(s.raw); if (rad) bump(buckets.radius, String(rad));
    // Content that already carries its own padding inside a surface with no extra inset merges
    // into the surface instead of adding a wrapper level.
    const node = content.kind === 'stack' && (!content.padding || pad.every((v) => !v))
      ? { ...content, padding: content.padding || pad }
      : { kind: 'stack', direction: 'column', gap: 0, padding: pad, children: [{ ...content, box: relBox(ub, s.b) }] };
    Object.assign(node, { id: uid('c'), figma: s.raw.id, name: s.raw.name, synthetic: true, w: r1(s.b.width), h: r1(s.b.height), background: bg, ...(rad ? { radius: rad } : {}), ...(strokeOf(s.raw) ? { border: strokeOf(s.raw) } : {}), ...(shadowsOf(s.raw).length ? { shadow: shadowsOf(s.raw) } : {}) });
    pool = pool.filter((o) => o !== s && !inside.includes(o)).concat([{ b: s.b, node, z: s.z }]);
  }
  const emptyArt = (x) => x.kind === 'stack' && !(x.children || []).length && !x.absolute && (x.background || []).every((l) => l.type === 'vector' || l.type === 'image' || l.type === 'gradient');
  const decorative = (it) => it.node && (it.node.kind === 'shape' || (it.node.kind === 'vector' && it.node.role === 'illustration') || emptyArt(it.node));
  let decor = pool.filter((it) => decorative(it) && pool.some((o) => o !== it && !decorative(o) && intersects(o.b, it.b)));
  pool = pool.filter((it) => !decor.includes(it));
  // Pins / labels sitting on a large illustration (map markers, hotspots on a photo): the
  // illustration and its pins become one "pin map" — an in-flow block whose image sets the size
  // and whose pins are positioned in % of it, so it scales at every width (flowing pins in a row
  // loses their positions; px-absolute pins overflow on mobile). Only for a layer that does not
  // cover the whole area (a full-bleed band background keeps its content in flow).
  const outerArea = (outer.width || 0) * (outer.height || 0);
  // A pin is at most 1/20 of the layer. Exception: a layer the same size as one that already became a
  // pin map (cards in one strip) takes pins up to 1/5, so a two-line caption (291x57 on a 620x500 card)
  // keeps its card gradient like its siblings; before, that gradient fell to the strip decor and was lost.
  const pinsOf = (d, ratio = 20) => pool.filter((it) => contains(d.b, it.b) && area(d.b) > area(it.b) * ratio && area(d.b) < outerArea * 0.85);
  const mapped = [];
  const sameSize = (d) => mapped.some((m) => Math.abs(m.width - d.b.width) <= 2 && Math.abs(m.height - d.b.height) <= 2);
  for (const pass of [20, 5]) for (const d of [...decor]) {
    if (pass === 5 && !sameSize(d)) continue;
    const pins = pool.length > 1 ? pinsOf(d, pass) : [];
    if (!pins.length || pins.length >= pool.length) continue;
    const w = r1(d.b.width); const h = r1(d.b.height);
    const map = {
      id: uid('o'), kind: 'overlay', role: 'pin-map', name: d.node.name || 'Map', w, h,
      children: [{ ...d.node, box: { x: 0, y: 0, w, h }, role: 'pin-map-image' }, ...pins.map((p) => ({ ...p.node, box: relBox(p.b, d.b), role: 'pin' }))],
    };
    pool = pool.filter((it) => !pins.includes(it)).concat([{ b: d.b, node: map, z: d.z }]);
    decor = decor.filter((x) => x !== d);
    mapped.push(d.b);
  }
  const withDecor = (node) => (decor.length && node ? { ...node, decor: decor.map((d) => ({ ...d.node, box: relBox(d.b, outer) })) } : node);
  if (!pool.length) return withDecor({ id: uid('o'), kind: 'overlay', children: [] });
  if (pool.length === 1) {
    if (!decor.length) return pool[0].node;
    // One content block over decor (e.g. a 1440 block on a full-bleed blueprint band): its inset
    // inside the band is real padding (or centring), not a 0-padding wrapper.
    // (The caller turns the child's box into padding against the real surface box.)
    return withDecor({ id: uid('k'), kind: 'stack', direction: 'column', gap: 0, alignItems: 'start', single: true, children: [{ ...pool[0].node, box: relBox(pool[0].b, outer) }] });
  }
  const ys = bands(pool, 'y');
  if (ys.length > 1) return withDecor({ id: uid('k'), ...stackFrom(ys, 'column', outer, warnings) });
  const xs = bands(pool, 'x');
  if (xs.length > 1) return withDecor({ id: uid('k'), ...stackFrom(xs, 'row', outer, warnings) });
  warnings.push(`overlay: ${pool.length} overlapping layers (${pool.map((p) => p.node.kind).join(', ')}) at y=${Math.round(outer.y)} — kept absolute; decide: custom widget, image, or restructure`);
  return withDecor({ id: uid('o'), kind: 'overlay', children: pool.map((it) => ({ ...it.node, box: relBox(it.b, outer) })) });
}

function autoLayout(n, kids, warnings) {
  const flow = kids.filter((k) => k.layoutPositioning !== 'ABSOLUTE');
  const abs = kids.filter((k) => k.layoutPositioning === 'ABSOLUTE');
  const dir = n.layoutMode === 'HORIZONTAL' ? 'row' : 'column';
  const pad = [n.paddingTop || 0, n.paddingRight || 0, n.paddingBottom || 0, n.paddingLeft || 0];
  pad.forEach(addSpace); addSpace(n.itemSpacing || 0);
  const b = box(n);
  const innerW = b.width - pad[1] - pad[3];
  let justify = { MIN: 'start', CENTER: 'center', MAX: 'end', SPACE_BETWEEN: 'space-between' }[n.primaryAxisAlignItems || 'MIN'];
  // Content that already fills the frame (social icons row 4×50 + 3×10 = 230 in a 230 frame):
  // "center" only matters inside that exact width. On the site the row is wider, and centring
  // shifted the icons away from their label. Start is what the design shows.
  if (justify === 'center' && n.layoutMode !== 'NONE') {
    const L = n.layoutMode === 'HORIZONTAL' ? 'width' : 'height';
    const inner = n.layoutMode === 'HORIZONTAL' ? innerW : b.height - pad[0] - pad[2];
    const used = flow.reduce((t, k) => t + box(k)[L], 0) + (n.itemSpacing || 0) * Math.max(0, flow.length - 1);
    if (flow.length > 1 && used >= inner - 2) justify = 'start';
  }
  const alignItems = { MIN: 'start', CENTER: 'center', MAX: 'end', BASELINE: 'baseline' }[n.counterAxisAlignItems || 'MIN'];
  const children = flow.map((k) => {
    const node = build(k, warnings);
    if (!node) return null;
    const kb = box(k);
    const sizing = dir === 'row' ? k.layoutSizingHorizontal : k.layoutSizingVertical;
    return { ...node, box: { x: r1(kb.x - b.x), y: r1(kb.y - b.y), w: r1(kb.width), h: r1(kb.height) }, sizing: { main: (sizing || 'FIXED').toLowerCase(), cross: ((dir === 'row' ? k.layoutSizingVertical : k.layoutSizingHorizontal) || 'FIXED').toLowerCase(), grow: k.layoutGrow || 0 }, ...(dir === 'row' ? { basis: +((kb.width / innerW) * 100).toFixed(2) } : {}) };
  }).filter(Boolean);
  const overlay = abs.map((k) => { const node = build(k, warnings); const kb = box(k); return node && { ...node, box: { x: r1(kb.x - b.x), y: r1(kb.y - b.y), w: r1(kb.width), h: r1(kb.height) } }; }).filter(Boolean);
  return {
    kind: 'stack', direction: dir, gap: n.primaryAxisAlignItems === 'SPACE_BETWEEN' ? 0 : (n.itemSpacing || 0), justify, alignItems,
    wrap: n.layoutWrap === 'WRAP' ? { rowGap: n.counterAxisSpacing || n.itemSpacing || 0 } : null, padding: pad, autoLayout: true,
    children, ...(overlay.length ? { absolute: overlay } : {}),
  };
}

function build(n, warnings) {
  if (!visible(n) || n.isMask) return null;
  const fp = fieldParts(n);
  if (fp) return fieldNode(n, fp);
  if (isButton(n)) return { ...buttonNode(n), ...hoverOf(n, true) };
  const ib = iconButtonNode(n);
  if (ib) return ib;
  const l = leaf(n);
  if (l) return l;
  if (!CONTAINER_TYPES.has(n.type) && n.type !== 'RECTANGLE') return null;
  // A mask layer clips its siblings: it contributes the shape (radius), not a colour.
  const mask = (n.children || []).find((k) => k.isMask && visible(k));
  const kids = (n.children || []).filter((k) => visible(k) && !k.isMask);
  const { background, content } = backgroundLayers(n, kids);
  const b = box(n);
  const maskRadius = mask ? (mask.type === 'ELLIPSE' ? '50%' : radiusOf(mask)) : 0;
  // "Mask group" / frame that only holds an image: it's an image (with the mask's radius).
  const imgs = background.filter((x) => x.type === 'image');
  if (!content.length && imgs.length && !background.some((x) => x.type === 'colour' && !mask)) {
    // Designers stack several photos inside one mask group (alternatives, overlays). Only the
    // TOP layer is visible, and it may not cover the whole mask. Taking the first child used the
    // hidden bottom photo (wrong image on the page). Export the group itself, exactly as Figma
    // renders it (clipped to the mask), and drop the per-layer exports.
    let asset = imgs[imgs.length - 1].asset, fit = imgs[imgs.length - 1].fit;
    if (mask || background.length > 1) {
      const layerIds = new Set(background.map((x) => x.asset).filter(Boolean));
      for (let i = assets.length - 1; i >= 0; i--) if (layerIds.has(assets[i].node)) assets.splice(i, 1);
      asset = addAsset(n, 'image', n.name).node; fit = 'cover';
    }
    return { id: uid('i'), kind: 'image', figma: n.id, asset, fit, w: r1(b.width), h: r1(b.height), radius: maskRadius || radiusOf(n), name: n.name };
  }
  let layout;
  if (n.layoutMode && n.layoutMode !== 'NONE') layout = autoLayout(n, content, warnings);
  else if (!content.length) layout = { kind: 'stack', direction: 'column', gap: 0, children: [] };
  else {
    const inner = unionBox(content.map((c) => ({ b: box(c) })));
    const c = cut(content, inner, warnings);
    if (!c) layout = { kind: 'stack', direction: 'column', gap: 0, children: [] };
    else {
      layout = c.kind === 'stack' || c.kind === 'overlay' ? c : { kind: 'stack', direction: 'column', gap: 0, children: [{ ...c, box: { x: 0, y: 0, w: r1(inner.width), h: r1(inner.height) } }] };
      const pad = [r1(inner.y - b.y), r1(b.x + b.width - inner.x - inner.width), r1(b.y + b.height - inner.y - inner.height), r1(inner.x - b.x)];
      // Content wider than its frame (negative padding) = a horizontally scrolling strip.
      if (pad.some((v) => v < -1)) layout.overflow = true;
      // Strip scrolled in the design (first card starts left of the frame): keep that offset.
      if (pad[3] < -1) layout.lead = r1(-pad[3]);
      // The frame's inset adds to any padding the content stack already has (e.g. a surface that
      // fills the frame and insets its own content) — never overwrite it.
      const own = Array.isArray(layout.padding) ? layout.padding : [0, 0, 0, 0];
      layout.padding = pad.map((v, i) => (Math.abs(v) < 0.5 || v < 0 ? 0 : v) + (own[i] || 0));
      if (layout.kind === 'stack') layout.padding = centreInsteadOfPad(layout, layout.padding, b.width);
      // Groups have no padding of their own (their box is their content); only real surfaces count.
      if (background.length || n.type === 'FRAME') layout.padding.filter((v) => v <= 250).forEach(addSpace);
    }
  }
  const radius = radiusOf(n); if (radius) bump(buckets.radius, String(radius));
  const sh = shadowsOf(n); sh.forEach((s) => bump(buckets.shadow, `${s.x} ${s.y} ${s.blur} ${s.spread} ${s.colour}`));
  const border = strokeOf(n); if (border) addColour(border.colour, 'border');
  const node = {
    id: uid('c'), figma: n.id, name: n.name, ...(n.componentId ? { component: COMPONENTS[n.componentId]?.name || n.componentId } : {}),
    ...layout, w: r1(b.width), h: r1(b.height),
    ...(background.length ? { background } : {}), ...(radius ? { radius } : {}), ...(sh.length ? { shadow: sh } : {}), ...(border ? { border } : {}),
    ...(n.clipsContent ? { clip: true } : {}), ...((n.opacity ?? 1) < 1 ? { opacity: n.opacity } : {}), ...hoverOf(n),
  };
  // Horizontal scrolling frame or overflowing row of cards = carousel/slider candidate.
  if (/HORIZONTAL/.test(n.overflowDirection || '') || (layout.overflow && layout.direction === 'row')) {
    node.carousel = true;
    warnings.push(`carousel: «${n.name}» scrolls horizontally / overflows — build as a slider (confirm behaviour)`);
  }
  if (maskRadius && !node.radius) { node.radius = maskRadius; node.clip = true; }
  // Single-child wrapper without styling: unwrap (keeps the tree shallow).
  if (node.kind === 'stack' && node.children?.length === 1 && !node.background && !node.border && !node.shadow && !node.radius && !node.absolute && node.padding?.every((p) => p === 0)) {
    return { ...node.children[0], w: node.children[0].w ?? node.w };
  }
  return node;
}

// ---- repeat detection (cards, logos, stats) -------------------------------------------------
function signature(n) {
  if (!n) return '';
  if (n.kind !== 'stack' && n.kind !== 'overlay') return n.kind + (n.kind === 'text' ? `:${n.font.size}:${n.font.weight}` : '');
  return `${n.kind}:${n.direction || ''}[${(n.children || []).map(signature).join(',')}]`;
}
function markRepeats(n, out, path = []) {
  if (!n || !n.children) return;
  const groups = {};
  n.children.forEach((c, i) => { const s = signature(c); if (c.kind === 'stack' || c.kind === 'button' || c.kind === 'image') (groups[s] ||= []).push(i); });
  for (const [sig, idx] of Object.entries(groups)) {
    if (idx.length >= 3 && sig.length > 6) {
      n.repeat = n.repeat || [];
      n.repeat.push({ indexes: idx, count: idx.length });
      out.push({ parent: n.id, name: n.name || null, count: idx.length, sample: textsOf(n.children[idx[0]]).slice(0, 3) });
    }
  }
  n.children.forEach((c, i) => markRepeats(c, out, [...path, i]));
}
function textsOf(n) { const t = []; (function w(x) { if (!x) return; if (x.kind === 'text') t.push(x.text.slice(0, 30)); if (x.kind === 'button') t.push(x.label.text); (x.children || []).forEach(w); })(n); return t; }

// ---- heading levels -------------------------------------------------------------------------
function assignTags(sections) {
  const all = [];
  sections.forEach((s, si) => (function w(x) { if (!x) return; if (x.kind === 'text') all.push({ t: x, si }); (x.children || []).forEach(w); (x.absolute || []).forEach(w); })(s.layout));
  // 1) Figma text style named H1..H6 decides. 2) Unnamed text takes the tag of the named style
  // with the same size and weight. 3) Otherwise rank the remaining heading sizes. Numbers
  // ("50", "13,000+", "24/7/365") are stats, never headings.
  const byName = (t) => { const m = /^\s*h([1-6])\b/i.exec(t.styleName || ''); return m ? `h${m[1]}` : null; };
  const isStat = (t) => /^[\s\d.,:/+\-%$€£₹#kKmMbB×x]+$/.test(t.text.trim()) && /\d/.test(t.text);
  const named = new Map();
  for (const { t } of all) { const tag = byName(t); if (tag) named.set(`${t.font.size}|${t.font.weight}`, tag); }
  const namedBySize = new Map();
  for (const [k, tag] of named) namedBySize.set(Number(k.split('|')[0]), tag);
  const bodySize = mode(all.filter((a) => a.t.text.length > 60).map((a) => a.t.font.size)) || 16;
  const free = [...new Set(all.filter((a) => !byName(a.t) && !isStat(a.t)).map((a) => a.t.font.size).filter((s) => s > bodySize && !namedBySize.has(s)))].sort((a, b) => b - a);
  const usedLevels = [...new Set([...named.values()].map((v) => Number(v[1])))];
  const nextLevels = [1, 2, 3, 4, 5, 6].filter((l) => !usedLevels.includes(l) || l > Math.max(0, ...usedLevels));
  for (const { t } of all) {
    if (isStat(t)) { t.tag = 'span'; t.role = 'stat'; continue; }
    t.tag = byName(t) || named.get(`${t.font.size}|${t.font.weight}`) || namedBySize.get(t.font.size)
      || (t.font.size > bodySize ? `h${nextLevels[Math.min(nextLevels.length - 1, free.indexOf(t.font.size))] || 6}` : t.text.length < 30 && t.font.size < bodySize ? 'span' : 'p');
  }
  // Exactly one h1: the first h1 stays, later ones become h2.
  let seen = false;
  for (const { t } of all) if (t.tag === 'h1') { if (seen) t.tag = 'h2'; seen = true; }
  if (!seen) { const top = all.filter((a) => /^h/.test(a.t.tag)).sort((a, b) => b.t.font.size - a.t.font.size)[0]; if (top) top.t.tag = 'h1'; }
}

// ---- sections -------------------------------------------------------------------------------
const warnings = [];
const fb = box(frame);
const grid = (frame.layoutGrids || []).find((g) => g.pattern === 'COLUMNS' && g.visible !== false);
const contentWidth = grid && grid.alignment === 'STRETCH' ? fb.width - 2 * (grid.offset || 0) : grid?.sectionSize && grid.count ? grid.count * grid.sectionSize + (grid.count - 1) * (grid.gutterSize || 0) : null;
const pageBg = solidFill(frame);
addColour(pageBg, 'background', styleName(frame, 'fill'));

const top = (frame.children || []).filter(visible).sort((a, b) => box(a).y - box(b).y);
const sections = [];
for (const n of top) {
  const b = box(n);
  const prev = sections[sections.length - 1];
  const role = /header|nav/i.test(n.name) || (b.y - fb.y < 10 && b.height <= 200 && textsIn(n).length >= 3) ? 'header'
    : /footer/i.test(n.name) || /footer/i.test(COMPONENTS[n.componentId]?.name || '') ? 'footer' : 'section';
  const layout = build(n, warnings);
  if (!layout) continue;
  const s = {
    id: `s${sections.length + 1}`, figma: n.id, name: n.name, role,
    box: { x: r1(b.x - fb.x), y: r1(b.y - fb.y), w: r1(b.width), h: r1(b.height) },
    fullBleed: b.width >= fb.width - 2, overlapsPrevious: !!prev && b.y < prev._bottom - 2,
    layout,
  };
  s._bottom = b.y + b.height;
  if (s.overlapsPrevious && role !== 'header') warnings.push(`section "${n.name}" overlaps the one above (y=${s.box.y}) — likely an overlay/negative margin; check`);
  sections.push(s);
}
// A header drawn inside the first section (hero frame with the nav layered on top): split it out.
if (sections[0] && sections[0].role !== 'header' && sections[0].layout.kind === 'overlay') {
  const s0 = sections[0];
  const navLike = (x) => { let n = 0; (function w(y) { if (!y) return; if (y.kind === 'text' || y.kind === 'button') n++; (y.children || []).forEach(w); })(x); return n >= 3; };
  const idx = s0.layout.children.findIndex((c) => c.box && c.box.y <= 5 && c.box.h <= 220 && navLike(c));
  if (idx >= 0) {
    const head = s0.layout.children[idx];
    s0.layout.children.splice(idx, 1);
    if (s0.layout.children.length === 1 && !s0.layout.decor) s0.layout = s0.layout.children[0];
    sections.unshift({ id: 's0', figma: head.figma || s0.figma, name: head.name || 'Header', role: 'header', overlay: true, box: { x: 0, y: 0, w: head.box.w, h: head.box.h }, fullBleed: head.box.w >= fb.width - 2, layout: head });
    warnings.push('header: found inside the first section and split out as an overlay (transparent) header');
  }
}
// A header that overlaps the hero is a transparent/overlay header.
sections.forEach((s, i) => { if (s.role === 'header' && sections[i + 1] && sections[i + 1].box.y < s.box.y + s.box.h - 2) s.overlay = true; });
assignTags(sections);
const repeats = [];
sections.forEach((s) => markRepeats(s.layout, repeats));
sections.forEach((s) => delete s._bottom);

// ---- QA expectations ------------------------------------------------------------------------
function expectations(s) {
  const checks = [];
  const absTexts = [];
  (function w(x, ox, oy) {
    if (!x) return;
    const bx = x.box ? { x: ox + x.box.x, y: oy + x.box.y } : { x: ox, y: oy };
    if (x.kind === 'text') absTexts.push({ x, at: bx });
    if (x.kind === 'button') absTexts.push({ x: x.label, at: bx, button: x });
    if (x.kind === 'image') checks.push({ k: 'img', x: bx.x, y: bx.y, w: x.w, h: x.h });
    const nx = x.kind === 'stack' || x.kind === 'overlay' ? bx : bx;
    (x.children || []).forEach((c) => w(c, nx.x + (x.padding ? 0 : 0), nx.y));
    (x.absolute || []).forEach((c) => w(c, nx.x, nx.y));
  })(s.layout, 0, 0);
  for (const { x, at, button } of absTexts) {
    const first = x.text.replace(/\s+/g, ' ').trim().slice(0, 48);
    if (first.length < 2) continue;
    checks.push({
      k: button ? 'btn' : 'text', t: first, x: r1(at.x), y: r1(at.y), w: button ? button.w : x.w,
      fs: x.font.size, fw: x.font.weight, lh: x.font.lineHeight, ff: x.font.family, c: x.colour, tag: x.tag,
    });
  }
  return { id: s.id, name: s.name, h: s.box.h, checks };
}
// Expectations use Figma's absolute node positions relative to the section (reliable whatever the
// inferred layout), so recompute positions from the raw tree.
function figmaExpect(s, n, skipIds = new Set()) {
  const sb = box(n);
  const checks = [];
  const meet = (a, b) => {
    if (!b) return a;
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
  };
  // Clip = what is actually visible: frames that clip content and mask groups crop their images.
  (function w(x, clip) {
    if (!visible(x) || x.isMask || (x !== n && skipIds.has(x.id))) return;
    if (x.type === 'FRAME' && x.clipsContent) clip = meet(box(x), clip);
    const mask = (x.children || []).find((c) => c.isMask && visible(c));
    if (mask) clip = meet(box(mask), clip);
    if (isButton(x)) {
      const t = textsIn(x)[0]; const b = box(x);
      checks.push({ k: 'btn', t: t.characters.replace(/\s+/g, ' ').trim().slice(0, 48), x: r1(b.x - sb.x), y: r1(b.y - sb.y), w: r1(b.width), h: r1(b.height), fs: t.style.fontSize, fw: t.style.fontWeight, ff: t.style.fontFamily, c: solidFill(t), bg: solidFill(x) || solidFill((x.children || []).find((c) => c.type === 'RECTANGLE') || {}) });
      return;
    }
    if (x.type === 'TEXT') {
      const b = box(x); const st = x.style || {};
      const t = x.characters.replace(/\s+/g, ' ').trim();
      if (t.length >= 2) checks.push({ k: 'text', t: t.slice(0, 48), x: r1(b.x - sb.x), y: r1(b.y - sb.y), w: r1(b.width), h: r1(b.height), fs: st.fontSize, fw: st.fontWeight, lh: st.lineHeightUnit === 'INTRINSIC_%' ? null : r1(st.lineHeightPx), ls: r1(st.letterSpacing || 0), ff: st.fontFamily, c: solidFill(x), ...(st.textAutoResize && st.textAutoResize !== 'WIDTH_AND_HEIGHT' ? { ar: st.textAutoResize } : {}) });
      return;
    }
    // Icons (vector-only, icon sized): must exist and be visible on the page (QA inventory).
    if (x !== n && ['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'REGULAR_POLYGON', 'GROUP', 'FRAME', 'INSTANCE'].includes(x.type)) {
      const b = box(x);
      const only = (function v(y) { if (!visible(y)) return true; if (y.type === 'TEXT' || imageFill(y)) return false; return (y.children || []).every(v); })(x);
      const drawn = (function d(y) { return ['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'REGULAR_POLYGON'].includes(y.type) || (y.children || []).some(d); })(x);
      if (only && drawn && b.width >= 8 && b.height >= 8 && b.width <= 120 && b.height <= 120) { checks.push({ k: 'icon', t: x.name.slice(0, 40), x: r1(b.x - sb.x), y: r1(b.y - sb.y), w: r1(b.width), h: r1(b.height) }); return; }
      // A larger vector-only group is ONE illustration (exported as one image): its small parts
      // (map pins, strokes) are not separate icons on the page.
      // (Section-wide decor / line art is part of a background composite: no check of its own.)
      // (An auto-layout row of icons — social links — is NOT one illustration: walk into it.)
      if (only && drawn && (b.width > 120 || b.height > 120) && !x.layoutMode) { if (b.width >= sb.width * 0.8) return; checks.push({ k: 'img', t: x.name.slice(0, 40), x: r1(b.x - sb.x), y: r1(b.y - sb.y), w: r1(b.width), h: r1(b.height) }); return; }
    }
    if (imageFill(x) && !(x.children || []).length) {
      const b = meet(box(x), clip);
      if (b.width >= 8 && b.height >= 8) checks.push({ k: 'img', x: r1(b.x - sb.x), y: r1(b.y - sb.y), w: r1(b.width), h: r1(b.height) });
      return;
    }
    (x.children || []).forEach((c) => w(c, clip));
  })(n, null);
  // One image per visible box (stacked image layers inside one mask = one image on the page).
  const seenBox = new Set();
  for (let i = checks.length - 1; i >= 0; i--) {
    const c = checks[i];
    if (c.k !== 'img') continue;
    const k = `${Math.round(c.x)}|${Math.round(c.y)}|${Math.round(c.w)}|${Math.round(c.h)}`;
    if (seenBox.has(k)) checks.splice(i, 1); else seenBox.add(k);
  }
  // Off-frame items (carousel slides scrolled out of the design frame) are not on screen: no check.
  const W = s.box.w;
  return { id: s.id, name: s.name, role: s.role, x: s.box.x, y: s.box.y, h: s.box.h, w: s.box.w, checks: checks.filter((c) => c.x + (c.w || 0) > 4 && c.x < W - 4) };
}
const expect = {
  frame: FRAME_ID, width: fb.width, height: fb.height,
  sections: sections.map((s) => {
    const shared = sections.filter((o) => o.figma === s.figma);
    const e = figmaExpect(s, findNode(frame, s.figma), new Set(sections.filter((o) => o !== s && o.figma !== s.figma).map((o) => o.figma)));
    if (shared.length > 1) {
      // Header split out of the hero: the header keeps checks inside its band, the hero the rest.
      const head = shared.find((o) => o.role === 'header');
      e.checks = e.checks.filter((c) => (s.role === 'header' ? c.y < head.box.h : c.y >= head.box.h));
    }
    return e;
  }),
};

// ---- outline -------------------------------------------------------------------------------
function outline(x, depth = 0) {
  if (!x) return [];
  const pad = '  '.repeat(depth);
  const sz = x.w ? ` ${Math.round(x.w)}×${Math.round(x.h || 0)}` : '';
  const extra = [x.marginBefore ? `+${x.marginBefore}` : '', x.basis ? `${x.basis}%` : '', x.alignSelf ? `self:${x.alignSelf}` : ''].filter(Boolean).join(' ');
  let line;
  switch (x.kind) {
    case 'text': line = `${x.tag || 'text'} "${x.text.replace(/\s+/g, ' ').slice(0, 50)}" ${x.font.family} ${x.font.weight} ${x.font.size}/${x.font.lineHeight} ${x.colour}${x.styleName ? ` [${x.styleName}]` : ''}`; break;
    case 'button': line = `button "${x.label.text}" bg ${x.background || '-'} pad ${x.padding.join('/')} r${JSON.stringify(x.radius)}${x.icon ? ` icon-${x.icon.position}` : ''}`; break;
    case 'image': line = `image ${x.fit} (${x.name})`; break;
    case 'vector': line = `${x.role} svg (${x.name})`; break;
    case 'divider': line = `divider ${x.orientation} ${x.colour}`; break;
    case 'shape': line = `shape ${x.shape} ${x.colour}`; break;
    case 'overlay': line = `OVERLAY (absolute layers)`; break;
    case 'iconbtn': line = `icon-tile «${x.name}» icon ${x.iconW}×${x.iconH} bg ${x.background || '-'}${x.border ? ' border' : ''} r${JSON.stringify(x.radius)}`; break;
    case 'field': line = `field «${x.name}»`; break;
    default: line = `${x.direction === 'row' ? 'ROW' : 'COL'} gap ${x.gap}${x.padding ? ` pad ${x.padding.join('/')}` : ''}${x.justify && x.justify !== 'start' ? ` justify:${x.justify}` : ''}${x.alignItems && x.alignItems !== 'start' ? ` align:${x.alignItems}` : ''}${x.wrap ? ' wrap' : ''}${x.autoLayout ? ' (auto layout)' : ''}${x.background ? ` bg[${x.background.map((b) => b.colour || b.type).join(', ')}]` : ''}${x.repeat ? ` REPEAT×${x.repeat[0].count}` : ''}${x.name ? ` «${x.name}»` : ''}`;
  }
  return [`${pad}- ${line}${sz}${extra ? ` (${extra})` : ''}`, ...[...(x.children || []), ...(x.absolute || [])].flatMap((c) => outline(c, depth + 1))];
}

// ---- write ----------------------------------------------------------------------------------
fs.mkdirSync(OUT, { recursive: true });
const ir = { version: 1, source: { frame: FRAME_ID, name: frame.name }, page: { width: fb.width, height: fb.height, contentWidth, background: pageBg, grid: grid || null }, sections, repeats, warnings };
fs.writeFileSync(path.join(OUT, `${NAME}.ir.json`), JSON.stringify(ir, null, 1));
fs.writeFileSync(path.join(OUT, `${NAME}.tokens-raw.json`), JSON.stringify({ styles: Object.values(STYLES).map((s) => `${s.styleType}:${s.name}`), ...buckets }, null, 1));
fs.writeFileSync(path.join(OUT, `${NAME}.expect.json`), JSON.stringify(expect));
const seen = new Set();
fs.writeFileSync(path.join(OUT, `${NAME}.assets.json`), JSON.stringify(assets.filter((a) => !seen.has(a.node) && seen.add(a.node)), null, 1));
const md = [`# ${frame.name} (${FRAME_ID}) — ${fb.width}×${fb.height}`, `Content width: ${contentWidth ?? 'unknown'} · page background ${pageBg}`, '',
  ...sections.flatMap((s) => [`## ${s.id} ${s.role.toUpperCase()} «${s.name}» y=${s.box.y} h=${s.box.h}${s.fullBleed ? ' full-bleed' : ''}${s.overlay ? ' OVERLAY-HEADER' : ''}`, ...outline(s.layout), '']),
  '## Repeated groups', ...repeats.map((r) => `- ${r.count}× in «${r.name}»: ${r.sample.join(' | ')}`), '', '## Warnings', ...warnings.map((w) => `- ${w}`)];
fs.writeFileSync(path.join(OUT, `${NAME}.ir.md`), md.join('\n') + '\n');
const count = (k) => { let c = 0; JSON.stringify(sections, (key, v) => { if (v && v.kind === k) c++; return v; }); return c; };
console.log(`${NAME}: ${sections.length} sections · ${count('text')} text · ${count('button')} buttons · ${count('image')} images · ${count('vector')} vectors · ${count('stack')} stacks · ${count('overlay')} overlays · ${repeats.length} repeat groups · ${assets.length} assets · ${warnings.length} warnings`);
