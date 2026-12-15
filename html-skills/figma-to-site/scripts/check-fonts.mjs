#!/usr/bin/env node
/**
 * check-fonts: list every font family/weight used in export_design output, where it is used,
 * and classify it so unresolved fonts can be put to the user at Phase 3.
 *
 * Usage: node check-fonts.mjs <export-dir> [--fonts-dir <dir>]... [--styleguide "Family A,Family B"]
 *   --fonts-dir   local folders to search (recursively) for font files (.woff2/.woff/.ttf/.otf). Repeatable.
 *   --styleguide  families named in the Style Guide (treated as "intended", still need a source).
 *
 * Status per family:
 *   LOCAL    files whose name matches the family were found in --fonts-dir
 *   GOOGLE   family is in the built-in common-Google-Fonts list (confirm at fonts.google.com)
 *   UNKNOWN  no local files, not in list -> ASK THE USER: Adobe/Typekit kit? custom file? design mistake?
 * Never substitute a font silently; unresolved ones go to "Needs your confirmation".
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import { homedir } from "node:os";

const argv = process.argv.slice(2);
const dirs = [], sg = [];
let target = "";
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--fonts-dir") dirs.push(argv[++i]);
  else if (argv[i] === "--styleguide") sg.push(...argv[++i].split(",").map((s) => s.trim()).filter(Boolean));
  else target = argv[i];
}
if (!target) { console.error("usage: check-fonts.mjs <export-dir> [--fonts-dir <dir>] [--styleguide \"A,B\"]"); process.exit(1); }
const exp = (p) => resolve(p.replace(/^~/, homedir()));
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const GOOGLE = ["Inter","Roboto","Open Sans","Lato","Montserrat","Poppins","Rubik","Manrope","Nunito","Nunito Sans","Raleway","Oswald","Playfair Display","Merriweather","Source Sans 3","Source Sans Pro","DM Sans","DM Serif Display","Work Sans","Barlow","Barlow Condensed","Bebas Neue","Anton","Mulish","Karla","Cabin","Libre Baskerville","Lora","PT Sans","PT Serif","Fira Sans","Josefin Sans","Quicksand","Archivo","Archivo Black","Space Grotesk","Outfit","Plus Jakarta Sans","Figtree","Sora","Urbanist","Jost","Bitter","Crimson Text","EB Garamond","Cormorant Garamond","Abril Fatface","Lexend","IBM Plex Sans","Noto Sans","Noto Serif","Titillium Web","Heebo","Kanit","Prompt","Public Sans","Red Hat Display","Syne"].map(norm);

function files(p, out = []) {
  let st; try { st = statSync(p); } catch { return out; }
  if (st.isFile()) { if (/\.(woff2?|ttf|otf)$/i.test(p) && !p.includes("__MACOSX")) out.push(p); return out; }
  for (const n of readdirSync(p)) files(join(p, n), out);
  return out;
}
function designs(p, out = []) {
  const st = statSync(p);
  if (st.isFile()) return basename(p) === "design.json" ? [p] : out;
  for (const n of readdirSync(p)) {
    const f = join(p, n);
    if (statSync(f).isDirectory()) designs(f, out); else if (n === "design.json") out.push(f);
  }
  return out;
}

const fam = new Map(); // family -> {count, weights:Set, sizes:Set, where:Set, sample:Set}
for (const d of designs(exp(target))) {
  const frame = basename(join(d, ".."));
  (function walk(n) {
    if (n.type === "TEXT" && n.style?.fontFamily) {
      const s = n.style;
      const e = fam.get(s.fontFamily) ?? { count: 0, weights: new Set(), sizes: new Set(), where: new Set(), sample: [] };
      e.count++; e.weights.add(s.fontWeight); e.sizes.add(s.fontSize); e.where.add(frame);
      if (e.sample.length < 3 && n.characters) e.sample.push(n.characters.slice(0, 28));
      fam.set(s.fontFamily, e);
    }
    for (const c of n.children ?? []) walk(c);
  })(JSON.parse(readFileSync(d, "utf8")).document ?? JSON.parse(readFileSync(d, "utf8")));
}

const local = dirs.flatMap((d) => files(exp(d)));
const sgn = sg.map(norm);
const rows = [...fam.entries()].sort((a, b) => b[1].count - a[1].count).map(([name, e]) => {
  const key = norm(name);
  const hit = local.filter((f) => norm(basename(f)).includes(key));
  const status = hit.length ? "LOCAL" : GOOGLE.includes(key) ? "GOOGLE" : "UNKNOWN";
  return { family: name, status, inStyleGuide: sgn.includes(key), uses: e.count,
    weights: [...e.weights].sort((a, b) => a - b).join("/"), sizes: [...e.sizes].sort((a, b) => a - b).join(","),
    frames: [...e.where].join(", "), sample: e.sample.join(" | "), localFiles: hit.slice(0, 3).map((f) => basename(f)) };
});
console.log(JSON.stringify(rows, null, 2));
const ask = rows.filter((r) => r.status === "UNKNOWN");
console.error(`\n${rows.length} families, ${ask.length} unresolved -> ask user: ${ask.map((r) => r.family).join(", ") || "none"}`);
