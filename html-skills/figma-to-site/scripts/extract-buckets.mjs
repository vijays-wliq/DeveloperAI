#!/usr/bin/env node
/**
 * Phase 1A buckets from export_design output (no Figma access, no dependencies).
 *
 * Usage: node extract-buckets.mjs <dir-or-design.json> [--json]
 *   <dir>  an export folder (e.g. ~/figma-exports/<file>); every design.json under it is read.
 * Prints COLORS / TYPE / SPACING / GEOMETRY with frequency counts.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const target = (args.find((a) => !a.startsWith("--")) ?? "").replace(/^~/, homedir());
if (!target) { console.error("usage: extract-buckets.mjs <dir-or-design.json> [--json]"); process.exit(1); }

function findDesigns(p) {
  const abs = resolve(p);
  if (statSync(abs).isFile()) return [abs];
  const out = [];
  for (const name of readdirSync(abs)) {
    const full = join(abs, name);
    if (statSync(full).isDirectory()) out.push(...findDesigns(full));
    else if (name === "design.json") out.push(full);
  }
  return out;
}

const hex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
const bump = (map, key, meta) => {
  const e = map.get(key) ?? { count: 0, meta: new Set() };
  e.count++;
  if (meta && e.meta.size < 4) e.meta.add(meta);
  map.set(key, e);
};

const colors = new Map(), type = new Map(), spacing = new Map(), geometry = new Map();
const files = findDesigns(target);
let nodes = 0;

function walk(n) {
  nodes++;
  const role = n.type === "TEXT" ? "text" : /VECTOR|BOOLEAN|STAR|LINE|ELLIPSE|POLYGON/.test(n.type) ? "icon" : "bg";
  for (const f of n.fills ?? []) if (f.type === "SOLID" && f.color && f.visible !== false) bump(colors, hex(f.color), role);
  for (const f of n.strokes ?? []) if (f.type === "SOLID" && f.color && f.visible !== false) bump(colors, hex(f.color), "border");
  if (n.type === "TEXT" && n.style) {
    const s = n.style;
    const lh = s.lineHeightPx && s.fontSize ? Math.round((s.lineHeightPx / s.fontSize) * 100) / 100 : "";
    bump(type, `${s.fontFamily} | ${s.fontWeight} (${s.fontStyle ?? ""}) | ${s.fontSize}px | lh ${lh} | ls ${Math.round((s.letterSpacing ?? 0) * 100) / 100}`, n.name.slice(0, 24));
  }
  for (const k of ["paddingLeft", "paddingRight", "paddingTop", "paddingBottom", "itemSpacing", "counterAxisSpacing"]) {
    if (typeof n[k] === "number" && n[k] > 0) bump(spacing, `${Math.round(n[k] * 100) / 100}`, k.replace(/^padding/, "pad-"));
  }
  if (n.cornerRadius) bump(geometry, `radius ${Math.round(n.cornerRadius * 100) / 100}`, n.type);
  if (Array.isArray(n.rectangleCornerRadii) && new Set(n.rectangleCornerRadii).size > 1) bump(geometry, `radii ${n.rectangleCornerRadii.join("/")}`, n.type);
  if (n.strokeWeight && (n.strokes ?? []).length) bump(geometry, `stroke ${n.strokeWeight}`, n.type);
  for (const e of n.effects ?? []) if (e.visible !== false) bump(geometry, `${e.type} r${e.radius} off ${e.offset?.x ?? 0},${e.offset?.y ?? 0}`, n.type);
  for (const c of n.children ?? []) walk(c);
}
for (const f of files) { const d = JSON.parse(readFileSync(f, "utf8")); walk(d.document ?? d); }

const rows = (map, numeric) =>
  [...map.entries()]
    .sort((a, b) => (numeric ? Number(a[0]) - Number(b[0]) : b[1].count - a[1].count))
    .map(([key, v]) => ({ value: key, count: v.count, usedBy: [...v.meta] }));

const result = {
  source: files, nodes,
  COLORS: rows(colors), TYPE: rows(type), SPACING: rows(spacing, true), GEOMETRY: rows(geometry),
};
if (asJson) { console.log(JSON.stringify(result, null, 2)); process.exit(0); }

const table = (title, list) => {
  console.log(`\n## ${title}  (${list.length} distinct)`);
  for (const r of list) console.log(`${String(r.count).padStart(5)} × ${r.value}   ${r.usedBy.length ? "← " + r.usedBy.join(", ") : ""}`);
};
console.log(`# Buckets from ${files.length} design.json file(s), ${nodes} nodes`);
table("COLORS", result.COLORS);
table("TYPE  (family | weight | size | line-height | letter-spacing)", result.TYPE);
table("SPACING (padding + gap, px, ascending)", result.SPACING);
table("GEOMETRY", result.GEOMETRY);
