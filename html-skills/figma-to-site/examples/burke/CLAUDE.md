# Burke — Global Base Rules

**This is the single source of truth for how every section of this project is built.**
When a design is given, build it **exactly** as designed — but always using the tokens, headings, buttons, spacing, colors and breakpoints defined below. Never invent a new value if a token already exists.

```
html/
├── index.html                      redirects to product-detail.html
├── product-detail.html             page 01
├── global.html                     living style guide + page index
├── CLAUDE.md  ·  TOKENS.md
└── assets/
    ├── css/
    │   ├── vendor.css              GLOBAL ONLY — tokens, reset, typography, buttons, breakpoints
    │   ├── global/pages-nav.css
    │   └── sections/               ONE FILE PER SECTION
    ├── js/vendor.js                mobile nav, gallery, slider — all init guarded
    ├── images/                     webp, extracted from the design PDF
    └── fonts/                      empty (Google Fonts links in use)
```

`vendor.css` is closed to section code. Every new section gets its **own** file in `assets/css/sections/` (§6.1). Animation library: **none** (§8).

---

## 0. Component Reference — `global.html`
Open `global.html` first. Copy the matching markup, add the section's BEM class alongside it. If nothing matches, build it and add it to `global.html` too.
It contains: pages index, display sizes, h1–h6 + p, `.section-title-wrap` (with desc / without / left / ruled), `.heading-orange`, all button variants, arrow links, the page shell.

### 0.1 Page index
Every new page gets a row in `.pages-nav` (zero-padded `#`, human page name, filename) in the same commit.

---

## 1. Non-Negotiable Rules
1. **Design accuracy first.** Match the design — layout, order, spacing, sizes, colors, states.
2. **Check `global.html` before writing anything.**
3. **Standard heading tags.** One `<h1>` per page, never skip levels; override size with a `--fontsize-*` token if visual ≠ semantic.
4. **Paragraphs use `<p>`** (`--fontsize-18`, Neue Kabel).
5. **Every value comes from a token.** No raw hex, no raw px font-sizes, no raw `font-weight` numbers in section CSS — use `--fontsize-*` and `--fW-*`.
6. **Every section has its own parent class**; every child has its own class.
7. **Native CSS nesting** under that one parent class (§6).
8. **Responsive only through the 7 fixed breakpoints** (§7).
9. **No inline `style=""`** (`global.html` excepted).
10. **No animation library** is installed. Don't add scroll JS; hover/focus use `--transition`.
11. **Accessibility is part of "done"**: landmarks, `alt`, `aria-label` on icon-only controls, visible focus.
12. **One CSS file per section**, linked after `vendor.css`.
13. **No icon fonts** — inline SVG with `currentColor`.
14. **Section titles are `.section-title-wrap`** — bare `<h2>`, no class/id, no title CSS (§3.1).
15. **Every new page gets a row in `global.html`.**

---

## 2. Colors (`:root`)

| Token | Value | Use |
|---|---|---|
| `--purple` / `--primary` | `#6a1e74` | buttons, prices, links, card borders |
| `--purple-dark` | `#3e1051` | top bar, footer, button hover |
| `--purple-mid` | `#5e1e65` | icons, footer hairlines |
| `--purple-light` | `#863399` | gradient end |
| `--purple-tint` | `#e1d1e3` | text on purple panel |
| `--green` | `#89b66d` | sale badge |
| `--blue` / `--lime` | `#1a589e` / `#89e069` | colour-options icon only |
| `--black` / `--ink` / `--white` | `#000` / `#151515` / `#fff` | headings / body text / surfaces |
| `--muted` / `--muted-light` | `#727272` / `#9b9898` | breadcrumb + spec values / share label + old price |
| `--line` | `#e6dbe2` | dividers, card borders |
| `--surface` / `--surface-warm` | `#f5f1f0` / `#fffbf9` | bands & cards / page bg |
| `--footer-text` / `--footer-muted` | `#b19fb9` / `#8a6e95` | footer labels / copyright |
| `--gradient1` / `--gradient2` | purple → purple-light | rep CTA panel (reverse for hover) |
| `--text` = `--ink`, `--primary` = `--purple` | | role aliases |

Never write a hex in section CSS. Add to `:root` first.

---

## 3. Typography
**Fonts:** `--font-display` Tobi Pro (Heavy 900 for headings, ExtraBold 800 for card titles/prices — files go in `assets/fonts/`, Fredoka is the interim fallback) · `--font-body` Neue Kabel (Typekit kit `mrf8bed`, `<link>` in every page head).
**Fixed:** `--fontsize-14 --fontsize-16 --fontsize-18 --fontsize-20 --fontsize-24 --fontsize-30 --fontsize-40` · **Fluid:** `--fontsize-60` = clamp 60→48 · **Display:** `--fontsize-80`.
**Font weights:** full set `--fW-thin` 100 · `--fW-extra-light` 200 · `--fW-light` 300 · `--fW-regular` 400 · `--fW-medium` 500 · `--fW-semibold` 600 · `--fW-bold` 700 · `--fW-extra-bold` 800 · `--fW-black` 900. Section CSS writes `font-weight: var(--fW-semibold)`, never `600`.
**Line heights:** `--bodyLh` 1.5 · `--lhTight` 1.1.

| Tag | Size | Family | Weight |
|---|---|---|---|
| h1, h2 | `--fontsize-60` | display | `--fW-black` |
| h3 | `--fontsize-40` | display | `--fW-black` |
| h4 | `--fontsize-30` | display | `--fW-black` |
| h5 / h6 | `--fontsize-24` / `--fontsize-20` | body | — |
| p | `--fontsize-18` | body | `--fW-regular` |

### 3.1 Section titles
```html
<div class="section-title-wrap">           <!-- add .section-title-left for left aligned -->
    <span class="title-eyebrow">Eyebrow</span>   <!-- optional -->
    <h2>Section Heading</h2>
    <div class="section-title-desc"><p>Copy.</p></div>   <!-- only when design has copy -->
</div>
```
Bare `<h2>`. Never write CSS for a section title. Give the `<section>` an `aria-label`.

---

## 4. Buttons & Links
`.btn` (20px / 700, padding `--sp20 --sp40`, radius `--r-btn`, full-width ≤575) + one variant:

| Class | Default | Hover |
|---|---|---|
| `.btn-primary` | purple fill, white text | `--purple-dark` fill |
| `.btn-outline` | white fill, purple border + text | purple fill, white text |
| `.btn-white` | white fill, purple text (on purple) | `--surface` fill |

Modifiers: `.btn-sm` (16px, `--sp15 --sp20`), `.btn-block` (100%), `.btn-icon`. Arrow link: `.btn-link` + `.btn-black` / `.btn-orange` (arrow is global; never write arrow markup).

### 4.1 Icons — inline SVG only, `fill="currentColor"`, explicit `width`/`height` + `viewBox`, `aria-hidden="true"` unless icon-only control (then `aria-label` on the control).

---

## 5. Spacing & Layout
`--container` 1920 · `--gutter` 100 (content = 1720). Header/top bar use a local `--sp50` inset; the product hero uses `--sp50` left / `--gutter` right.

**Vertical rhythm:** `vendor.css` sets `main section { margin-bottom: var(--sectionGap) }`. In this design:
- sections **with a background band** use `padding-block: var(--sectionGap)` (developmental-benefits);
- sections **without one** take no top padding — the previous section's margin is the gap — and may add `padding-bottom: var(--sectiongapHalf)` where the design shows a 150px gap (overview, related products).
Do not stack full `sectionGap` padding on top of the margin; that triples the gap.

**Spacing:** `--sp4 --sp8 --sp10 --sp15 --sp20 --sp30 --sp40 --sp50 --sp100` · grid gap `--g30`. Parent `gap` or single-direction `margin-bottom` between blocks.
**Radius:** `--r-btn` 4 · `--r-sm` 8 · `--r-md` 16 · `--r-lg` 30 · `--r-full`. **Shadows:** none in design. **Z:** `--z-sticky` 200 · `--z-drop` 210 · `--z-modal` 300. **Motion:** `--ease`, `--ease-out`, `--transition`.

---

## 6. Naming & CSS Authoring
### 6.1 One file per section — `assets/css/sections/<section>.css`, linked after `vendor.css` in page order. First line: `/* ====== <NAME> section css ====== */`.
### 6.2 BEM: `.<section>`, `.<section>__<el>`, `.<section>--<mod>`. The `<section>` carries the block class **and** matching `id`.
### 6.3 Skeleton
```html
<!-- ============ ABOUT ============ -->
<section class="about" id="about" aria-label="About">
  <div class="container">
    <div class="section-title-wrap"><h2>About Us</h2></div>
    <div class="about__grid">…</div>
  </div>
</section>
```
Images: `alt` + `width`/`height`; below the fold `loading="lazy"`.
### 6.4 One nested block per file, `&` prefix, max 3 levels, states nested under their element.
### 6.5 Property order: position → display/flex/grid → size → margin/padding → background/border/radius → font/color → transition/transform.

---

## 7. Breakpoints (only these)
`1599.98 · 1439.98 · 1365.98 · 1199.98 · 991.98 · 767.98 · 575.98` — `max-width`, desktop-first.

### 7.1 Already handled globally (do not redeclare in a section)
| Token | ≤1599 | ≤1439 | ≤1365 | ≤1199 | ≤991 | ≤767 | ≤575 |
|---|---|---|---|---|---|---|---|
| `--container` | 1845 | 1765 | 1615 | 1460 | 960 | 100% | — |
| `--gutter` | — | — | — | — | 50 | 30 | 20 |
| `--sectionGap` | — | — | — | 60 | — | 50 | — |
| `--g30` | — | — | — | 25 | 18 | 15 | 12 |
| `--fontsize-14/16/18` | — | — | — | 13/15/17 | 12/14/15 | 11/13/14 | — |
| `--fontsize-20/24` | — | — | — | 18/20 | 17/20 | 16/19 | — |
| `--fontsize-30/40` | — | — | — | 30/35 | 25/35 | 25/30 | — |
| `--fontsize-60` | — | — | — | 48 | — | 45 | 35 |
| `--fontsize-80` | — | — | — | 60 | 50 | 35 | 30 |
| `--sp30/40/50/100` | — | — | — | 25/30/40/80 | 20/25/35/65 | 15/20/25/50 | — |

Note: `--gutter` deliberately differs from the bootstrap's −20%/−25% (that left 150px of 375px as padding on phones).

### 7.2 Section responsive CSS goes at the bottom of that section's file, largest → smallest, only where the design changes.

---

## 8. Animation
None. Add a library only on request; then add its CDN links to every page and document its API here.

---

## 9. Section Delivery Checklist
- [ ] Matches the design at every breakpoint
- [ ] `global.html` checked first; new components added to it
- [ ] New page has its `.pages-nav` row
- [ ] Own file `assets/css/sections/<section>.css`; `vendor.css` untouched
- [ ] Block class + matching `id`; every child has a BEM class
- [ ] One `h1`; correct heading order; section title is `.section-title-wrap`; `aria-label` (not `aria-labelledby`)
- [ ] Zero raw hex, zero raw px font-sizes
- [ ] Vertical rhythm per §5 (no stacked sectionGap)
- [ ] One nested block, `&`, max 3 levels, responsive at the bottom
- [ ] Images have `alt` + `width`/`height`; below-fold `loading="lazy"`
- [ ] Icons are inline `currentColor` SVG
- [ ] Hover **and** `:focus-visible` work; keyboard reachable
- [ ] No inline `style`
- [ ] No horizontal scroll at 320px
