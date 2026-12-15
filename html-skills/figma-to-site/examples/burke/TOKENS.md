# Burke — TOKENS.md (Phase 3 approval gate)

**Source:** `design/02 Product Detail Page.pdf` — one artboard, 1920 × 4854. No Figma MCP, so **every number is measured from the PDF (Phase 1B), not read**. Colours come from the PDF's vector fills; sizes come from text-span sizes and shape rects.
**Summary:** 11 colours · 2 font families (names unconfirmed) · 9 type sizes · 9 spacing steps · 6 radii · 1 gradient.

---

## Colours

| Token | Value | Source |
|---|---|---|
| `--primary` / `--purple` | `#6a1e74` | 82 fills — buttons, headings, prices, card borders |
| `--purple-dark` | `#3e1051` | top bar + footer bg (merged `#3d1152` / `#3d0f50`) |
| `--purple-mid` | `#5e1e65` | 14 fills (icons/shading) — merged with `#691f74` |
| `--purple-light` | `#863399` | 13 fills — CTA gradient end |
| `--ink` | `#151515` | 65 fills — body text |
| `--black` | `#000000` | headings, outlines |
| `--white` | `#ffffff` | header, cards, button text |
| `--surface-warm` | `#fffbf9` | page bg |
| `--surface` | `#f5f1f0` | hero bg, Features/Benefits cards, Developmental band |
| `--line` | `#e6dbe2` | dividers (sampled) |
| `--green` | `#89b66d` | "Save over $3,000" badge |
| `--gradient1` | `linear-gradient(90deg, #6a1e74 50%, #863399)` | "Find Your Rep" CTA (the map image is overlaid) |

Role aliases: `--text: var(--ink)`, `--primary: var(--purple)`.
Dropped as one-offs: `#1a589e` (blue, 1 use), `#89e069` (1 use), `#e8eef5` (1 use) — these are inside icons or imagery.

## Fonts — ⚠ NOT DETECTABLE

The PDF has outlined Type3 glyphs, so the family names are not embedded.
- **Display** (h1–h4, prices, card titles): heavy rounded geometric face. This looks like **Burke's brand font**.
- **Body**: humanist sans with a slightly rounded feel.

I will not guess. I need the real names, or I'll use Google Fonts stand-ins (Fredoka for display, Mulish for body) and flag them.

`--font-display: "<TBC>", Georgia, serif`  ·  `--font-body: "<TBC>", system-ui, sans-serif`

## Type scale (name == desktop px)

| Tier | Tokens | Count in design |
|---|---|---|
| Fixed ≤40 | `--fontsize-14` `--fontsize-16` `--fontsize-18` `--fontsize-20` `--fontsize-24` `--fontsize-30` `--fontsize-40` | 14:3 · 16:17 · **18:68** · 20:23 · 24:8 · 30:5 · 40:6 |
| Fluid 41–70 | `--fontsize-60: clamp(3rem, 2.85rem + .75vw, 3.75rem)` /* 60–48 */ | 5 |
| Display >70 | `--fontsize-80: 80px` | 2 (CTA heading) |

Semantic mapping:
`h1 = --fontsize-60` (product name) · `h2 = --fontsize-60` (section titles) · `h3 = --fontsize-40` (Features, Cognitive…) · `h4 = --fontsize-30` (card titles) · `h5 = --fontsize-24` (price, phone) · `h6 = --fontsize-20` · `p = --fontsize-18` · `body = --fontsize-18` · small/top bar = `--fontsize-14` / `--fontsize-16`.
`--bodyLh: 1.5` (paragraph pitch is 28px at 18px → 1.55 → rounded to 1.5) · `--lhTight: 1.1` (CTA 80px lines have 80px pitch = 1.0 → bumped to 1.05; others ≈1.1).

## Spacing

`--sp4` `--sp8` `--sp10` `--sp15` `--sp20` `--sp30` `--sp40` `--sp50` `--sp100`
`--sectionGap: 100px` · `--sectiongapHalf: 50px` · `--g30: 30px` (gap between Features/Benefits and related cards) · `--container: 1920px` · `--gutter: 100px` (content = 1720px). The header uses a 50px side inset; this is local to the header.

## Geometry

| Token | Value | Used on |
|---|---|---|
| `--r-btn` | 4px | buttons, "New" badge, sale badge |
| `--r-sm` | 8px | thumbnails, breadcrumb pill |
| `--r-md` | 16px | related cards, Features/Benefits cards |
| `--r-lg` | 30px | "Find Your Rep" CTA panel |
| `--r-full` | 9999px | slider arrows, social icons |

Shadows: none seen → omitted. The z-index and ease tokens are fixed by the bootstrap.

---

## Needs your confirmation

1. **Fonts** (see above) — **blocking**.
2. All radii (4 / 8 / 16 / 30) are estimated from the render; the PDF rect data is square-cornered.
3. `--container: 1920` + `--gutter: 100`, vs. a 1720 container with 0 gutter.
4. `--bodyLh 1.5` and `--lhTight 1.1`.
5. `--fontsize-60` clamp coefficients are extrapolated from the bootstrap's `--fontsize-50` example.
6. Merged: `#3d1152` / `#3d0f50` / `#3e1051` → `#3e1051`; `#691f74` / `#5e1e65` → `#5e1e65`. Dropped as one-offs: `#1a589e`, `#89e069`, `#e8eef5`.
7. Grey for "Share it on:", the footer muted text and the copyright line: I'll use `--white` at ~60% opacity unless you give a hex.

## Step-down table (rounded to 5 where ≥20)

| Token | ≤1599 | ≤1439 | ≤1365 | ≤1199 | ≤991 | ≤767 | ≤575 |
|---|---|---|---|---|---|---|---|
| `--container` | 1845 | 1765 | 1615 | 1460 | 960 | 100% | 100% |
| `--gutter` | — | — | — | — | — | 80 | 75 |
| `--sectionGap` | — | — | — | 60 | — | 50 | — |
| `--g30` | — | — | — | 25 | 18 | 15 | 12 |
| `--fontsize-14` / `--fontsize-16` / `--fontsize-18` | — | — | — | 13 / 15 / 17 | 12 / 14 / 15 | 11 / 13 / 14 | — |
| `--fontsize-20` / `--fontsize-24` | — | — | — | 18 / 20 | 17 / 20 | 16 / 19 | — |
| `--fontsize-30` / `--fontsize-40` | — | — | — | 30 / 35 | 25 / 35 | 25 / 30 | — |
| `--fontsize-60` (fluid) | — | — | — | clamp min (48) | — | 45 | 35 |
| `--fontsize-80` (display) | — | — | — | 60 | 50 | 35 | 30 |
| `--sp30` | — | — | — | 25 | 20 | 15 | — |
| `--sp40` | — | — | — | 30 | 25 | 20 | — |
| `--sp50` | — | — | — | 40 | 35 | 25 | — |
| `--sp100` | — | — | — | 80 | 65 | 50 | — |

## Pages in scope

| # | Page | File |
|---|---|---|
| 01 | Product Detail (Nucleus NU-3805) | `product-detail.html` |
