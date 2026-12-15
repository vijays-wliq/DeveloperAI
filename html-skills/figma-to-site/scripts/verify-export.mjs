#!/usr/bin/env node
/**
 * verify-export: checks that an export_design export is COMPLETE. No dependencies.
 *
 * Usage: node verify-export.mjs <export-dir> [--json]
 *   <export-dir>  a folder that contains one or more frame folders (each with design.json), or a single frame folder.
 *
 * Per frame it reports:
 *   MISSING IMAGES   image fills used in design.json that are not in images/        -> re-export / render with export_image
 *   MISSING SVGS     real vector drawings (>= 8px both ways) not covered by icons/    -> re-export (plugin >= this version exports them)
 *   LOW-RES IMAGES   natural width < 2x the displayed width (blurry on retina)       -> ask the designer for a bigger image
 *   BIG SVG          icons/*.svg > 500 KB (usually a photo wrapped in SVG)           -> should be in images/
 * Exit code 1 when anything is MISSING (so a retry loop can use it), 0 otherwise.
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { homedir } from "node:os";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const target = (args.find((a) => !a.startsWith("--")) ?? "").replace(/^~/, homedir());
if (!target) { console.error("usage: verify-export.mjs <export-dir> [--json]"); process.exit(2); }

function findDesigns(p, out = []) {
  const st = statSync(p);
  if (st.isFile()) { if (p.endsWith("design.json")) out.push(p); return out; }
  for (const n of readdirSync(p)) {
    const f = join(p, n);
    if (statSync(f).isDirectory()) findDesigns(f, out);
    else if (n === "design.json") out.push(f);
  }
  return out;
}

function imageWidth(buf) {
  try {
    if (buf[0] === 0x89 && buf[1] === 0x50) return buf.readUInt32BE(16); // PNG
    if (buf[0] === 0xff && buf[1] === 0xd8) { // JPEG
      let i = 2;
      while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return buf.readUInt16BE(i + 7);
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
    if (buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") { // WebP
      const t = buf.slice(12, 16).toString();
      if (t === "VP8X") return 1 + buf.readUIntLE(24, 3);
      if (t === "VP8 ") return buf.readUInt16LE(26) & 0x3fff;
      if (t === "VP8L") return 1 + (buf.readUInt16LE(21) & 0x3fff);
    }
  } catch { /* fall through */ }
  return 0;
}

const files = findDesigns(resolve(target));
if (files.length === 0) { console.error("No design.json found under " + target); process.exit(2); }

const report = [];
let failed = false;
for (const d of files) {
  const dir = dirname(d);
  const raw = JSON.parse(readFileSync(d, "utf8"));
  const root = raw.document ?? raw;
  const refs = new Map();      // imageRef -> { name, width }
  const vectors = [];          // { id, name, w, h, covered }
  const idx = existsSync(join(dir, "assets-index.json")) ? JSON.parse(readFileSync(join(dir, "assets-index.json"), "utf8")) : { icons: [] };
  const iconIds = new Set((idx.icons ?? []).map((i) => i.id));

  (function walk(n, inIcon) {
    if (n.visible === false) return; // hidden layers are not part of the design
    const covered = inIcon || iconIds.has(n.id);
    const b = n.absoluteBoundingBox;
    for (const f of n.fills ?? []) {
      if (f.type === "IMAGE" && f.visible !== false && f.imageRef) {
        const e = refs.get(f.imageRef) ?? { name: n.name, width: 0 };
        e.width = Math.max(e.width, b?.width ?? 0);
        refs.set(f.imageRef, e);
      }
    }
    if ((n.type === "VECTOR" || n.type === "BOOLEAN_OPERATION") && n.visible !== false && b && b.width >= 8 && b.height >= 8 && !covered) {
      vectors.push({ id: n.id, name: n.name, w: Math.round(b.width), h: Math.round(b.height) });
    }
    for (const c of n.children ?? []) walk(c, covered);
  })(root, false);

  const imgDir = join(dir, "images");
  const have = existsSync(imgDir) ? readdirSync(imgDir) : [];
  const missing = [], lowres = [];
  for (const [h, e] of refs) {
    const file = have.find((x) => x.startsWith(h));
    if (!file) { missing.push({ hash: h.slice(0, 8), name: e.name, displayWidth: Math.round(e.width) }); continue; }
    const nat = imageWidth(readFileSync(join(imgDir, file)));
    if (nat && e.width && nat < e.width * 2) lowres.push({ name: e.name, natural: nat, display: Math.round(e.width), ratio: +(nat / e.width).toFixed(2) });
  }
  const iconDir = join(dir, "icons");
  const bigSvg = existsSync(iconDir) ? readdirSync(iconDir).filter((x) => statSync(join(iconDir, x)).size > 500_000) : [];

  const frame = { frame: dir.split(/[\\/]/).pop(), imageFills: refs.size, missingImages: missing, missingSvgs: vectors, lowResImages: lowres, bigSvgs: bigSvg };
  if (missing.length || vectors.length) failed = true;
  report.push(frame);
}

if (asJson) console.log(JSON.stringify(report, null, 2));
else {
  for (const r of report) {
    const bad = r.missingImages.length || r.missingSvgs.length;
    console.log(`${bad ? "✗" : "✓"} ${r.frame}  imageFills=${r.imageFills}  missingImages=${r.missingImages.length}  missingSvgs=${r.missingSvgs.length}  lowRes=${r.lowResImages.length}  bigSvg=${r.bigSvgs.length}`);
    for (const m of r.missingImages) console.log(`    MISSING IMAGE  ${m.hash}… "${m.name}" (shown ${m.displayWidth}px) -> render with export_image scale 2, save into images/`);
    for (const v of r.missingSvgs.slice(0, 15)) console.log(`    MISSING SVG    ${v.id} "${v.name}" ${v.w}x${v.h} -> re-export this node`);
    if (r.missingSvgs.length > 15) console.log(`    … ${r.missingSvgs.length - 15} more`);
    for (const l of r.lowResImages) console.log(`    LOW-RES        "${l.name}" natural ${l.natural}px vs shown ${l.display}px (${l.ratio}x) -> ask the designer for a larger image`);
    for (const b of r.bigSvgs) console.log(`    BIG SVG        icons/${b} (>500KB: probably a photo wrapped in SVG)`);
  }
  console.log(failed ? "\nINCOMPLETE: fix the MISSING items above (retry the export), then run this check again." : "\nCOMPLETE: every image fill and vector drawing is exported.");
}
process.exit(failed ? 1 : 0);
