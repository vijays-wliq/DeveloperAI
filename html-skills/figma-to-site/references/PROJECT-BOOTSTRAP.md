# PROJECT BOOTSTRAP — Figma → Design System → CLAUDE.md

> **Merged-setup edition.** Differences from the original Burke-Demo version:
> 1. **Phase 1A now uses the `figma-unlimited` plugin (`export_design`)** — no Figma REST, no
>    Figma MCP quota, no token, no file key. Phase 1B (screenshots/PDF) is the fallback only.
> 2. **Token names/scale follow `TOKENS-STANDARD.md`** (the agency token sheet): `--fontsize-120…16`,
>    `--s150…s10` (spacing was `--sp*`), explicit per-breakpoint steps, 7 breakpoints.
> 3. Section 2.8 breakpoints are unchanged (the same seven as the Burke `CLAUDE.md`).

**What this file is:** a one-time setup instruction set. Drop it into an **empty project folder**
next to a Figma design, tell Claude to run it, and it produces a complete, token-driven front-end
starter — `vendor.css`, `global.html`, `CLAUDE.md`, folder structure — with every colour, font,
font-size, spacing value, radius and breakpoint **auto-detected from the Figma file**.

After it runs, `CLAUDE.md` becomes the project's law and this file is no longer needed.

**How to use it:**

```
Read PROJECT-BOOTSTRAP.md and run it.
Figma: <paste figma.com URL, or point at a folder of design screenshots>
```

---

## Contents

| Phase | What happens | Output |
|---|---|---|
| 0 | Gather inputs, confirm design source | — |
| 1 | Extract raw design data from Figma | in-memory |
| 2 | Normalise raw values into a token set | `TOKENS.md` |
| 3 | **Approval gate** — user confirms the token set | — |
| 4 | Scaffold folders + `vendor.css` | `assets/…`, `vendor.css` |
| 5 | Build `global.html` style guide | `global.html` |
| 6 | Generate the project's `CLAUDE.md` | `CLAUDE.md` |
| 7 | Verify, then hand over | screenshot + summary |

**Do not skip Phase 3.** Everything downstream is built on those numbers; a wrong type scale
caught at Phase 3 costs a minute, caught at page 6 costs a day.

---

## PHASE 0 — Inputs

Establish these before doing anything else.

1. **Design source.** One of:
   - A `figma.com/design/…` or `figma.com/file/…` URL → use the `figma-unlimited` plugin (Phase 1A); needs the file open in Figma desktop.
   - **A folder of already-exported Figma data** — the project's `design/` folder (or any folder) that
     contains one sub-folder per exported frame (`Home_3260-11320/`, `About-Us_.../` …), each with
     `design.json`, `clean.json`, `images/`, `icons/`, `preview.png`. **Use it directly** — no PDF and no
     live plugin needed. Find every frame by searching the folder (recursively) for `design.json`; no extra
     "exported" sub-folder is required. Connect the plugin only for something missing (new frames, hover
     variants, missing images, Style Guide).
   - A folder of exported screenshots / PNGs / PDF → read them with the image reader (fallback only).
   - Several of these → prefer exported Figma data for numbers, screenshots/preview for layout intent.

2. **Is the `figma-unlimited` plugin connected?** Call `get_board_info`.
   - **Connected** (returns `fileName` / `pageName`) → Phase 1A. Confirm the file name matches the
     design the user means; if the plugin is attached to a different file, stop and ask them to
     open the right file and re-run *Plugins → Development → Figma Unlimited MCP*.
   - **"No Figma plugin is connected"** → ask the user to open the file in the Figma **desktop**
     app and run the plugin (keep the window open), then retry. Do not fall back silently.
   - **Plugin unavailable at all** → Phase 1B (measure from screenshots, then confirm every
     number with the user at Phase 3). Say plainly that values are measured, not read.
   Frame ids come from the `node-id` in the Figma URL (`4504-6858` → `4504:6858`) or from
   `list_nodes` / `find_nodes`. **No Figma file key or access token is ever needed.**

3. **Project name and page list.** Ask once: *"What is the project called, and which pages are in
   scope?"* Needed for `<title>`, the `global.html` page index and `CLAUDE.md`.

4. **Animation library.** Default to MotionFlow v1.0.0 (CDN, attribute-driven) unless the user
   names another. If the user wants none, drop §8 from the generated `CLAUDE.md` and remove the
   CDN links from the templates.

Ask all four in **one** message. Don't drip-feed questions.

---

## PHASE 1A — Extract from Figma (plugin connected)

Work one frame at a time (large files have 15k+ nodes; the plugin exports each frame on demand).

1. `get_board_info` → file name, page, node counts.
2. `list_nodes` (parentId = page, depth 0, types FRAME) → the artboards. Frame widths tell you
   which are desktop / tablet / mobile.
3. `export_design` with the page/section frame ids (max 10 per call, 1–3 is safer) → writes
   to `~/figma-exports/<file>/<frame>_<id>/`:
   `design.json` (full REST-shaped JSON), `clean.json` (reduced tree, asset paths linked),
   `variables.json`, `preview.png`, `images/`, `icons/`, `assets-index.json`, `manifest.json`.
   The tool returns a summary of unique fonts and solid colours.
4. Run the bucket extractor over all exported frames (frequency counts, Phase 1 buckets below):
   `node ~/.claude/skills/figma-to-site/scripts/extract-buckets.mjs ~/figma-exports/<file>`
5. Read `preview.png` for each frame to sanity-check what you extracted (and `export_image` for a
   fresh render when comparing a built page later).

If `variables.json` has real variables, trust them over anything measured.

Collect into four raw buckets, **keeping the count of how many times each value appears** — the
frequency is what separates a real token from a one-off (the extractor prints exactly these):

```
COLORS      hex → count, and which node types used it (text / bg / border / icon)
TYPE        (family, size, weight, lineHeight) → count, and which node names used it
SPACING     every padding and itemSpacing/gap value → count
GEOMETRY    corner radii, stroke widths, shadow/effect definitions → count
```

Never invent a value that is not in these buckets.

Known limits: padding keys are omitted by Figma when 0 (absent = 0). Figma's `fontWeight` is the
Figma number, not necessarily the CSS number the webfont renders — see 2.3b. Font *files* are not
in the export; ask the user for them.

---

**1A-verify (mandatory).** After exporting, run
`node ~/.claude/skills/figma-to-site/scripts/verify-export.mjs <export folder>`. It must end with `COMPLETE`.
MISSING IMAGE → re-export / render with `export_image` at scale 2 into `images/`; MISSING SVG → re-export that
node (large vector shapes are exported by the plugin); `INCOMPLETE` in the export summary or a timeout → retry in
smaller parts. **Never continue with a missing image or SVG, and never substitute a stock/placeholder image — use
only images exported from Figma.** LOW-RES (< 2× displayed width) → list under "Needs your confirmation".

---

## PHASE 1B — Extract from screenshots (no MCP)

Read every screenshot. For each, record the **image width** — that is the artboard width and tells
you the breakpoint the design targets.

Measure by proportion, not by pixel-guessing: find one element whose size you can anchor (usually
the container width or a known button height), then express everything else relative to it and
convert back to px using the artboard width.

Detect in this order — largest, most repeated things first, they are the most reliable:

1. Container width = distance between the left edge of body text and the right edge of the
   right-most content, on the widest artboard.
2. Section padding = vertical whitespace between the last element of one section and the first of
   the next, halved.
3. H1 → H6 → body sizes, by cap-height ratio against the container.
4. Grid gaps, card padding, radius, then colours (sample directly from the image).

Round everything per Phase 2 and **flag the whole set as "measured — please confirm"** in
`TOKENS.md`.

---

## PHASE 2 — Normalise raw data into tokens

This is the phase that matters. Raw Figma data is messy — 41 slightly different greys, font sizes
of 17.6px. Normalising turns that into a scale a human can hold in their head.

### 2.1 Global normalisation rules

- **Round every px to a whole number.** `17.6px → 18px`.
- **Desktop typography = exactly as Figma (user rule).** For the desktop (1920) artboard keep the Figma
  font-size, weight, line-height and letter-spacing as designed (`72px` stays `--fontsize-72: 72px`,
  never 70). Only round measured decimals to a whole px (`17.6 → 18`). The token name = the desktop px.
  The standard scale (`TOKENS-STANDARD.md`) is used for the **tablet / mobile step-downs**, not to
  change desktop values. A desktop value that is not in the standard scale simply gets its own token and
  its own step-downs (proposed in the confirmation table).
- **Snap to the nearest 5** for anything ≥ 20px applies to **spacing** (and to noise), not to desktop
  font sizes. `33px → 35px`, `62px → 60px`. Below 20px keep whole px (`4, 8, 10, 12, 14, 16, 18`).
- **Frequency beats snapping.** A value the design uses repeatedly (more than a one-off) is a deliberate
  design value: keep it exact as its own token. Snap only noise: measured decimals, one-offs, and
  near-duplicates within 2px (keep the more frequent). Never change a frequent value silently — if it is
  far from the standard scale, list it in `TOKENS.md` "Needs your confirmation" with its count.
- **Merge near-duplicates.** Two values within 2px of each other are the same token — keep the one
  with the higher frequency.
- **Drop one-offs.** A value used **once** in the whole design is not a token; it is a mistake or a
  detail. Fold it into the nearest neighbour. Exception: the single largest display size, which is
  usually a deliberate hero number.
- **Colours:** merge two hexes whose channels are all within 8 of each other. Keep the more frequent.

### 2.2 Fonts

```
--font-<family-slug>: "<Family>", <fallback stack>;
```

- Group every text node by family. Normally there are exactly **two**: a display face used by
  `h1`–`h4`, and a text face used by body/`p`/buttons/labels. Three is acceptable, four means you
  merged something wrong — re-check.
- The family used by the **largest** text nodes = display. The family used by the most **paragraph**
  nodes = body.
- Fallback stack: display → `Impact, sans-serif` for condensed/poster faces, otherwise
  `Georgia, serif` for serifs and `system-ui, sans-serif` for the rest. Body → `system-ui, sans-serif`.
- Build the Google Fonts `<link>` from the families and the weights actually present. Do not
  request weights the design never uses.

**2.2a check-fonts (mandatory, every project).** Run
`node ~/.claude/skills/figma-to-site/scripts/check-fonts.mjs ~/figma-exports/<file> --fonts-dir <project Fonts folder> --styleguide "<families named in Style Guide>"`.
It lists every family, weights, sizes, uses, frames, sample text and a status:
- **LOCAL** — font files found in the project's fonts folder → copy the needed weights to `html/assets/fonts/` and write `@font-face` (woff2 first).
- **GOOGLE** — common Google font → `<link>` (only weights used). Confirm at fonts.google.com.
- **UNKNOWN** — not local, not Google → **ask the user** at Phase 3: Adobe Fonts (needs Typekit kit ID)? custom/paid (needs files)? design mistake (which font instead)? Meanwhile use a fallback and mark it `missing font` in TOKENS.md.
- Style Guide families are the intended system; fonts seen only in pages (not in Style Guide) are listed separately as "odd fonts — confirm".
- **Role-based fallback rule (user-approved):** a font that appears in only 1–2 pages / a few nodes and is not in the Style Guide is treated as a design inconsistency. Use the font that is **globally dominant for that role** across all exported pages: buttons/links/labels/body copy → the body face (e.g. Neue Kabel); headings → the display face (e.g. Tobi Pro). Same logic for any heading or text. Keep the size/weight/line-height from the design; only the family changes.
- Record every such mapping in TOKENS.md under "Font substitutions (role rule)" (node text, page, design font → used font) so the user can see and veto it. A font used widely and systematically (e.g. a whole nav) is **not** an inconsistency — ask the user instead of applying the rule.
- **Never substitute a font silently** (outside the role rule above, which is always logged). Font files always live in the project's `html/assets/fonts/`.

### 2.3 Type scale — three tiers

> **Standard:** the default scale and its per-breakpoint steps are fixed in `TOKENS-STANDARD.md`
> (`--fontsize-120 … 16`, explicit values, no clamp). The tier text below explains the reasoning;
> if they disagree, `TOKENS-STANDARD.md` wins.

Sort every distinct font-size descending, then split:

| Tier | Range | Token form | Responsive behaviour |
|---|---|---|---|
| **Fixed** | ≤ 40px | `--fontsize-<size>: <size>px` (name == value) | stepped down at ≤1199.98 / ≤991.98 / ≤767.98 |
| **Fluid** | 41–70px | `--fontsize-<size>: clamp(<min>rem, <base>rem + <slope>vw, <max>rem)` | clamps itself, plus a hard step-down per breakpoint |
| **Display** | > 70px | `--fontsize-<size>: <size>px` | stepped down hard at every breakpoint |

Rules:
- **Token name is the desktop px value.** `--fontsize-24` is 24px. This is non-negotiable — it is what
  makes the scale readable at a glance six months later.
- Fluid `clamp()` min = **80% of max**, rounded to 5. `--fontsize-50` → `clamp(2.5rem, 2.375rem + 0.625vw, 3.125rem)` (50→40px).
- A tier is allowed to be empty. Small marketing sites often have no display tier.

Then map the semantic defaults from the design's real usage:

```
h1 = largest heading size found on a page title
h2 = section heading size
h3 = card / sub-heading size
h4 = smaller sub-heading
h5, h6 = the two label-ish sizes, in the body font
p  = the most frequent paragraph size
body = the most frequent UI/label size
```

### 2.3b Font weights

Weights are tokens too — section CSS never writes `font-weight: 600`, it writes
`font-weight: var(--fW-semibold)`.

**The weights come from the design file, per font family — there is no fixed set.** Take the
`(family, weight)` pairs from the TYPE bucket (Phase 1) and emit a token only for a weight the design
actually uses. Names are the standard weight names (this is the full vocabulary; use only the ones
that appear):

```
thin 100 · extra-light 200 · light 300 · regular 400 · medium 500 · semibold 600 ·
bold 700 · extra-bold 800 · black 900 (Heavy)
```

```css
/* Font Weight Variables — example for a design that uses 400 / 500 / 700 */
--fW-regular: 400;
--fW-medium: 500;
--fW-bold: 700;
```

Rules:
- **Token name = the weight's name, value = the CSS number.** `--fW-semibold` is 600.
- **Each font family has its own weight list.** The display face may ship Regular + Bold while the
  body face ships Light + Regular + Medium + Bold. Build the list per family from the design.
- **If both families map a name to the same number → one shared token** (`--fW-bold: 700`).
  **If the same name maps to different numbers across families → scope it by family slug:**
  ```css
  --fW-medium: 500;            /* body family */
  --fW-kabel-medium: 600;      /* display family: its "Medium" file renders as 600 */
  ```
  Headings use the family-scoped token, body text uses the shared one.
- **Figma name → CSS value is a per-family mapping, not a constant.** Figma's JSON may report
  `fontWeight: 500` for "Medium", but the webfont actually loaded may treat "Medium" as another
  number. Check which weights the real font files / Google Fonts request provide and set the token
  to the number that renders the right weight. Never copy the Figma number blindly.
- List every *(family, Figma style name) → token → CSS number* row in `TOKENS.md` under "Needs your
  confirmation" (Phase 3).
- The Google Fonts `<link>` requests exactly the weights that have a token — no more.
- Need a weight later that has no token? Add the token to `:root` first, then use it (same rule as
  colours).

### 2.4 Line heights

```
--bodyLh:  most frequent line-height on paragraph nodes, as a unitless ratio, rounded to 1 dp
--lhTight: most frequent line-height on heading nodes, rounded to 2 dp
```
Typical: `1.4` and `1.15`. If a design shows `1.0` on headings, use `1.05` — exactly 1 clips
descenders in most faces.

### 2.5 Colours

Name by **role**, never by appearance where a role exists. The generated names must survive a
rebrand — `--primary` survives, `--orange` does not, which is why both exist: literal names for the
palette, role aliases for everything section CSS actually consumes.

Emit in this order:

```css
/* BRAND */      --primary-*, --accent-*, gradients built from them
/* NEUTRALS */   --black --white --ink --muted --line --surface-* --dark-*
/* ROLE ALIASES */ --text --primary
```

- The most-used non-neutral colour = **brand primary**. The colour on primary buttons confirms it.
- Any colour used only on borders/dividers → `--line`. Only on secondary text → `--muted`.
- If the design uses gradients, capture both stops and emit them as `--gradient1` / `--gradient2`
  (one for default, one for hover — usually the same two stops reversed).
- Every hex appears **exactly once** in `:root` and nowhere else in the codebase.

### 2.6 Spacing

> **Standard:** use the scale and step-downs in `TOKENS-STANDARD.md` (`--s10 … --s150`). Detect from the
> design only to confirm it, or to add a step the design genuinely needs.

- **Snap rule (user-approved):** compare every design value with the agency standard scale
  (`--s10 … --s150`, `TOKENS-STANDARD.md` §3). If a value is **near** a standard step (≈ within 5px,
  e.g. 8 → 10, 90 → 100, 55 → 50) use the standard token. Values far from any step (e.g. 74, 133) are
  **not** snapped silently: list them under "Needs your confirmation" with where they occur and ask the
  user (snap to which step / keep as project token). Any change the user wants, ask first — never change spacing on assumption.
- Repeated on-scale values → standard token. Repeated off-scale values → propose a project token (`--s<n>`) and ask.
- The design usually has desktop artboards only: tablet/mobile spacing = agency step-downs, marked "inferred" in TOKENS.md for the user to approve.
- **Gap, not margin.** Space between siblings is always the parent's `gap` (flex/grid column or row). Do not use `margin-top`/`margin-bottom` between siblings (no `.title { margin-bottom }`, no `.btn { margin-top }`). If two gaps differ (title→text 30, text→button 50), wrap the pair in an inner flex element with its own `gap`. Analyse the design's spacing first, then pick the wrapper structure. Allowed margins: `margin-inline: auto`, `margin-top/left: auto` to push an item to the end of a flex container (prefer a `flex: 1` wrapper), and one-off optical fixes (list them).
- Show the evidence in the sheet: per spacing step, how many times it appears in the design (extract-buckets SPACING).
- Emit as `--s<n>` where **name == value**: `--s10: 10px`.
- Always include `--s4`, `--s8`, `--s10`, `--s15`, `--s20` even if the design only shows some
  of them; small gaps always turn up later.
- **`--sectionGap`** = the most frequent vertical padding between sections (the single most
  important spacing number on the site).
- **`--sectiongapHalf`** = half of it, rounded to 5.
- **`--g40`** = the most frequent grid/flex gap between cards. Keep the historical name `--g40`
  only if the value is 40px; otherwise name it `--g<value>`.
- **`--container`**, **`--gutter`**, **`--container-pad`** are **design-specific** — detect them per
  project (procedure in `TOKENS-STANDARD.md` §4), never reuse another project's numbers. List them
  under "Needs your confirmation" at Phase 3.

### 2.6b Interactions & behaviour (extract from Figma, do not guess)
The plugin export (`design.json`) carries the prototype data. Check it for every project:
- `interactions[]` (`ON_HOVER`, `ON_CLICK`, `ON_DRAG`, `AFTER_TIMEOUT` …) + `transitionNodeID` → the **destination variant** (e.g. `Property 1=Variant2`). Export those destination node ids with `export_design` (assets=false) and diff against the default variant: fills, text colour, borders, sizes, opacity. That diff **is** the hover/active/open state. Transition `type` + `duration` + `easing` → CSS `transition` (SMART_ANIMATE 0.3s EASE_OUT = `--ease-out`).
- `scrollBehavior: STICKY_SCROLLS` on a node → `position: sticky` (header). `FIXED` → `position: fixed`.
- Variants whose content is much bigger than the default (e.g. a 1920×569 "Variant3" on a nav link) are mega menus / dropdowns / modals: build them as their own component and add them to `global.html`.
- Tabs, accordions, sliders and scroll animations are **not** in the Figma data unless the prototype wires them: list what you found, and ask the user for the animation convention (library, presets) instead of inventing it.
- Record every state in `TOKENS.md` ("Interactions") with its source node id, and mark anything inferred.

### 2.6d Section spacing — each section owns its padding
- **Never** put `gap` / `margin-bottom` on `<main>` or a wrapper to space sections. Every section carries its own vertical padding (`padding-block: var(--sectionGap)`).
- Full-bleed **bands** (own background): `padding-block` inside the band. Sections that touch (09 Partnership) simply stack.
- When the design shows a gap between two *plain* sections (no background), give the lower section `padding-top: var(--sectionGap)`; give a section `padding-bottom` only when the next block is a band or the footer. A different gap (100 instead of 150) = a different padding on that section, not a negative margin.
- A section-title block never carries outer margin; the parent's `gap` spaces it from the content (§2.6).

### 2.6c Responsive conventions (design usually has desktop only)
Unless the design shows otherwise:
- **Header:** logo + search + menu toggle stay on ONE row at every width (never wrap under the logo); hide the CTA first (≤575), shrink the logo, shrink gaps. Nav becomes a toggled panel ≤1199.
- **Top bar:** keep the promo text visible (centred); hide the secondary links on mobile.
- **Footer bottom bar:** on mobile, legal links (Terms · Accessibility · Privacy) go **above** the copyright line — swap with `flex-direction: column-reverse` (DOM order stays copyright → legal).
- **Logos** (header and footer) scale down at tablet/mobile (footer 260 → 200 → 160); never keep a desktop-size logo on a phone.
- **Footer columns:** 5 → wrap → 2 cols (≤767) → 1 col (≤575).
- **No fixed px widths on layout columns** (footer columns, grids): use proportional `flex: <design-width> 1 0` / `fr` so they shrink with the viewport. A fixed width that fits at 1920 clips at 1436.
- **`min-height` from the design (e.g. 614/637 on a banner) applies on desktop only**; reset to `0` at ≤1365 and let content + padding set the height. Put modifier/variant overrides **before** the media queries so they cannot beat the reset.
- **Icons and logos scale down**: feature/number icons 70–80 → 56–60 (≤991) → 50 (≤767); marquee/partner logos ≈ 0.75 (≤991) and ≈ 0.55 (≤575). Large hero/footer logos shrink too.
- **Buttons are never full-width on mobile** (keep `width: max-content`, smaller side padding).
- **Slider arrows**: at ≤767 move them to **centre-bottom** (below the slides), not beside the title or over the CTA.
- `overflow-x: auto` forces `overflow-y: auto` → a stray vertical scrollbar. Sliders use Swiper (below); any scroller needs `overflow-y: hidden`.
- Hover states follow the Figma variant geometry: a hidden white rectangle that is 540×440 behind a 540×494 card means the white fill is behind the **image only**, not the title.
- **Multi-column footers/grids:** a column holding fixed-size children (5 social circles = 290px, big logo) overflows when its proportional width gets smaller than that. Below ≈1600 give the brand/wide block its own full row and let the other columns share the next row (`flex: 1 1 0; min-width: 160px`); social icon rows get `flex-wrap: wrap`; 2 columns at ≤991; 1 at ≤575.
- Test each page at 1920, 1600, 1436, 1233, 1024, 900, 768, 500 and 320 (in-between widths expose overflow that the standard breakpoints hide) and confirm: no wrapped header, no horizontal scroll, images/logos proportionate.

### 2.7 Geometry & motion

```
--r-btn / --r-sm / --r-md / --r-lg / --r-xl    from the radius bucket, smallest → largest
--r-full: 9999px                               always
--shadow-sm / --shadow-md / --shadow-lg        from the effect bucket; if the design has none,
                                               omit them rather than inventing shadows
--z-sticky: 200  --z-drop: 210  --z-modal: 300 always, fixed
--ease: .25s ease
--ease-out: .3s cubic-bezier(.2,.7,.3,1)
--transition: all .3s ease-in-out
```

### 2.8 Breakpoints — always these seven, never others

Desktop-first, `max-width`, always `.98`:

```
1599.98 · 1439.98 · 1365.98 · 1199.98 · 991.98 · 767.98 · 575.98
```

This is fixed regardless of what the Figma file contains. Figma artboards tell you *what changes*,
not *where the breakpoint sits*.

Derive the **token step-down table** — the single most valuable thing this bootstrap produces,
because it makes every future layout responsive for free:

| Token group | ≤1599.98 | ≤1439.98 | ≤1365.98 | ≤1199.98 | ≤991.98 | ≤767.98 | ≤575.98 |
|---|---|---|---|---|---|---|---|
| `--container` | −4% | −8% | −16% | −24% | fixed 960px | `100%` | `100%` |
| `--gutter` | — | — | — | — | — | −20% | −25% |
| `--sectionGap` | — | — | — | −40% | — | −50% of base | — |
| `--g40` (grid gap) | — | — | — | −25% | −40% | −50% | −60% |
| Fixed type ≤40px | — | — | — | −8% | −14% | −20% | — |
| Fluid type 41–70 | — | — | — | to clamp min | — | −25% | −40% |
| Display type >70 | — | — | — | −25% | −38% | −55% | −65% |
| `--s25`…`--s100` | — | — | — | −20% | −35% | −50% | — |

Round every result to 5. Only re-declare a token at a breakpoint where it actually changes — a
token that carries through is simply absent from that block.

---

## PHASE 3 — Approval gate

Write **`TOKENS.md`** and stop. It must contain:

1. A one-paragraph summary: *N colours, N font families, N type sizes, N spacing steps detected.*
2. Every token as a table: **token name · value · where it came from** (node name / frequency count).
3. A **"Needs your confirmation"** list — every value that was measured rather than read, every
   near-duplicate you merged, every one-off you dropped.
4. The semantic mapping (`h1 = --fontsize-65`, `p = --fontsize-18`, …) and the font-weight mapping
   (Figma style name → `--fW-*` token → CSS number).
5. The step-down table with real numbers filled in.
6. **Typography confirmation table (mandatory, built from ALL exported frames/sections, not one page).**
   First analyse every frame (run `extract-buckets.mjs` over the whole export folder), then show the user
   one table per text role and wait for the answer **before any global style is written**:

   | Use (role) | Figma value (family · weight · size · line-height) | Used (count · frames) | Suggested token (`--fontsize-*` · `--fW-*`) | Why (exact / snapped / role-font rule) | Confirm |
   |---|---|---|---|---|---|

   - One row per distinct `(family, weight, size, line-height)` found; group by role: body/`p`, h1–h6,
     display/hero (`.t-display`), buttons (note header vs normal), nav, footer, labels/captions, other.
   - Always show the **raw Figma value next to your suggestion**. For **desktop the suggestion is the Figma
     value exactly** (§2.1 desktop rule) — the suggestion column is where you propose the **tablet / mobile
     step-downs** (from the standard scale, or derived for non-standard sizes). Never change a frequently
     used value silently.
   - State the totals: *N distinct font sizes, N families, N weights used globally*.
   - List **what the global styles will contain** (`body`, `p`, `h1`–`h6`, `.t-display`, button/nav text)
     and which sizes/weights each maps to, so the user sees exactly what becomes global and what stays
     section-specific.
   - Odd fonts / one-offs go in a separate "needs your decision" block (§2.2 role rule, logged).
   - The user may change any row; update only that row and re-confirm. Only after "confirmed" write the
     tokens, `vendor.css` and the global heading/body styles.

Then ask: *"Confirm these tokens and I'll scaffold the project."* Do not write `vendor.css` before
the user answers. If they correct a value, update `TOKENS.md` and re-confirm only that value.

---

## PHASE 4 — Scaffold

### 4.1 Folder structure

```
<project>/
├── index.html
├── global.html                     living style guide + page index
├── CLAUDE.md                       generated in Phase 6
├── TOKENS.md                       generated in Phase 3
└── assets/
    ├── css/
    │   ├── vendor.css              GLOBAL ONLY — tokens, reset, typography, buttons, breakpoints
    │   ├── global/                 shared components that are not sections (pages-nav, forms…)
    │   └── sections/               ONE FILE PER SECTION
    ├── js/
    │   ├── vendor.js               nav toggle, accordions, sliders — all init guarded
    │   └── global/                 optional per-feature helpers
    ├── images/
    └── fonts/                      only for self-hosted faces
```

Multi-page sites: once a page needs 3+ of its own sections, give it a folder —
`assets/css/<page>/<section>.css` — instead of crowding `sections/`.

### 4.2 `assets/css/vendor.css`

Write it in exactly this order. Everything in `{{ }}` comes from `TOKENS.md`; everything else is
boilerplate that is identical in every project.

```css
/* ===================================================================
   TOKENS
   =================================================================== */
:root {
    /* COLORS */
    {{ --brand and neutral colours, one per line, hex only, in the Phase 2.5 order }}
    {{ --gradient1 / --gradient2 if the design uses gradients }}

    /* ROLE ALIASES */
    --text: var(--ink);
    --primary: var({{ --brand-primary }});

    /* FONTS */
    {{ --font-<display>: "<Family>", <stack>; }}
    {{ --font-<body>:    "<Family>", <stack>; }}

    /* Font Size Variables (name==value) */
    {{ fixed tier, ascending — e.g. --fontsize-24: 24px; }}
    {{ fluid tier as clamp(), with a "/* 50 - 40 */" comment showing the real range }}
    {{ display tier — e.g. --fontsize-90: 90px; }}

    /* Font Weight Variables */
    {{ only the weights the design uses, per family — e.g. --fW-regular: 400; --fW-bold: 700; }}
    {{ family-scoped token where a family maps a name to a different number: --fW-<family>-<name> }}

    --bodyLh: {{ }};
    --lhTight: {{ }};

    /* CONTAINER & SPACE */
    --container: {{ }};
    --gutter: {{ }};
    --sectionGap: {{ }};
    --sectiongapHalf: {{ }};
    {{ --sp* scale, ascending }}
    {{ --g<n>: grid gap }}

    /* RADIUS / SHADOW / Z / EASE */
    {{ --r-* }}
    {{ --shadow-* }}
    --overlay: rgba(0, 0, 0, .55);
    --z-sticky: 200;
    --z-drop: 210;
    --z-modal: 300;
    --ease: .25s ease;
    --ease-out: .3s cubic-bezier(.2, .7, .3, 1);
    --transition: all .3s ease-in-out;

    /* SCROLLBAR */
    --scrollbar-width: 10px;
    --scrollbar-thumb: var(--primary);
    --scrollbar-thumb-hover: {{ darker primary — a real darker value, not an alias }};

    /* ---------------------------------------------------------------
       GLOBAL BREAKPOINTS — container / gutter / gap / type tokens step
       down here, so every layout using .container or these tokens
       follows automatically. Nested inside :root so all values for a
       given token name live in one place.
       --------------------------------------------------------------- */
    @media (max-width: 1599.98px) { {{ only tokens that change }} }
    @media (max-width: 1439.98px) { {{ … }} }
    @media (max-width: 1365.98px) { {{ … }} }
    @media (max-width: 1199.98px) { {{ … }} }
    @media (max-width:  991.98px) { {{ … }} }
    @media (max-width:  767.98px) { {{ … }} }
    @media (max-width:  575.98px) { {{ … }} }
}

/* ===================================================================
   RESET / BASE
   =================================================================== */
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

[hidden] { display: none !important; }

html {
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) transparent;
    -webkit-text-size-adjust: 100%;
    overflow-x: clip;
    scroll-behavior: smooth;
}

/* NOT nested under html — WebKit only honours these at the top level. */
::-webkit-scrollbar { width: var(--scrollbar-width); }
::-webkit-scrollbar-thumb {
    background: var(--scrollbar-thumb);
    border-radius: var(--r-full);
    &:hover { background: var(--scrollbar-thumb-hover); }
}

body {
    font-family: var({{ --font-body }});
    font-size: var({{ --fontsize-<body> }});
    line-height: var(--bodyLh);
    color: var(--text);
    background: var(--white);
    -webkit-font-smoothing: antialiased;
    overflow-x: clip;
}

img, video, svg { display: block; max-width: 100%; height: auto; }
a { color: inherit; text-decoration: none; }
ul { list-style: none; }
button {
    border: 0; background: none; color: inherit;
    font-family: inherit; cursor: pointer;
    transition: var(--transition);
}

/* The one global vertical rhythm rule. Section padding stacks on top of this,
   so the real gap between two sections is padding + sectionGap + padding. */
main section { margin-bottom: var(--sectionGap); overflow-x: clip; }

:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }

/* ===================================================================
   TYPOGRAPHY
   =================================================================== */
{{ h1–h4 → display font, font-weight var(--fW-*) per Figma, line-height var(--lhTight) }}
{{ h5–h6 → body font, font-weight var(--fW-*), line-height var(--lhTight) }}
{{ p     → body font, size var(--fontsize-<p>), line-height var(--bodyLh) }}
p + p { margin-top: var(--s20); }

/* ===================================================================
   LAYOUT UTILITIES
   =================================================================== */
.container {
    width: 100%;
    max-width: var(--container);
    margin-inline: auto;
    padding-inline: var(--gutter);
}

.sr-only {
    position: absolute; width: 1px; height: 1px;
    padding: 0; margin: -1px; overflow: hidden;
    clip: rect(0, 0, 0, 0); border: 0;
}

.skip-link {
    position: fixed; inset-block-start: 0; inset-inline-start: 0;
    z-index: var(--z-modal);
    width: 0; height: 0; overflow: hidden;
    background: var(--white); color: var(--primary);
}
.skip-content:focus, .skip-footer:focus {
    width: auto; height: auto;
    padding: var(--s15) var(--s25);
    font-weight: var(--fW-semibold); clip: auto;
}

/* ===================================================================
   BUTTONS
   =================================================================== */
{{ .btn base from the design: size, weight, padding, radius, transition,
   display:block, width:max-content }}
{{ .btn-primary / .btn-white (or the design's real variants) with hover states }}
{{ .btn-icon: flex, centered, gap }}
{{ @media (max-width: 575.98px) inside .btn → full width, reduced padding, centered }}

/* The arrow link. The arrow is a masked SVG on ::after whose background-color is
   currentColor, so it always matches the link's own colour and no section ever
   writes arrow markup or arrow CSS. */
.btn-link {
    position: relative;
    display: flex; align-items: center;
    width: max-content; max-width: 100%;
    font-family: var({{ --font-display }});
    font-size: var({{ --fontsize-<n> }});

    &::after {
        flex: 0 0 auto;
        width: 22px; height: 10px;
        margin-left: var(--s10);
        background-color: currentColor;
        content: '';
        transition: var(--transition);
        -webkit-mask: url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 10" fill="none"><path d="M17 9L21 5L17 1M21 5H1" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>') no-repeat center;
                mask: url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 10" fill="none"><path d="M17 9L21 5L17 1M21 5H1" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>') no-repeat center;
        -webkit-mask-size: contain;
                mask-size: contain;
    }
    &:hover::after { margin-left: var(--s20); }

    &.btn-black  { color: var(--black); }
    &.btn-orange { color: var(--primary); }
}

/* ===================================================================
   SECTION TITLES
   =================================================================== */
/* One block for every section heading on the site. Sections never style
   their own title — that is the whole point of this component. */
.section-title-wrap {
    display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    gap: {{ --s<title→desc gap> }};   /* spacing AFTER the block comes from the parent's gap, never a margin */
    text-align: center;

    & .title-eyebrow {
        font-weight: var(--fW-bold);
        text-transform: uppercase;
        color: var(--primary);
    }

    & h2:not(.section-title) span { color: var(--primary); }

    & .section-title-desc {
        max-width: {{ measured desc width }};
        & p { font-size: var({{ --fontsize-<lead> }}); }
    }

    &.section-title-left { align-items: flex-start; text-align: left; }
}

/* centred heading with a rule on each side */
.section-title {
    display: flex; align-items: center; justify-content: center;
    gap: var(--s30);
    width: 100%;
    text-align: center;

    &::before, &::after {
        flex: 1;
        height: 1px;
        max-width: min(50vw, 820px);
        background: var(--black);
        content: "";
    }
}

.heading-orange span { color: var(--primary); }

/* ===================================================================
   HELPERS
   =================================================================== */
.txt-primary { color: var(--primary); }
```

**What must never enter `vendor.css` after this point:** anything scoped to one section. The file is
closed the moment Phase 4 ends. New global token or global component → `vendor.css` **and** a demo
in `global.html`. Anything else → the section's own file.

### 4.3 `assets/js/vendor.js`

Keep it small and **guard every init** so one missing element never breaks the page:

```js
document.addEventListener('DOMContentLoaded', () => {
    const nav = document.getElementById('primary-nav');
    if (nav) { /* toggle, backdrop, Esc-to-close, focus trap */ }

    const accordions = document.querySelectorAll('[data-accordion]');
    if (accordions.length) { /* … */ }
});
```

No scroll animation code — that is the animation library's job (§8 of the generated `CLAUDE.md`).

---

## PHASE 5 — `global.html`

The living style guide. It is the first file a teammate opens and the first file Claude opens
before building any section. Build it with:

1. **`.pages-nav`** — a table of every page in the build (`#` · Page Name · Link), styled by
   `assets/css/global/pages-nav.css`. Seed it with the pages from Phase 0.
2. **Display headings** — one row per display token, sized inline (`global.html` is the *only* file
   where inline `style` is allowed, and only for this).
3. **`h1`–`h6` + `p`**, rendered as bare tags so the global CSS is what you see.
4. **Heading helpers** — `.heading-orange`, `.section-title`, `.section-title-wrap` in all three
   forms (with desc, without desc, with eyebrow).
5. **Every button variant** and both arrow-link colours.
6. **The page shell** — skip links → `header#header` → `main#main` → `footer#footer` → `vendor.js`,
   shown as copyable markup.

Rule that keeps it alive: **a new component is not done until it is also in `global.html`.**

---

## PHASE 6 — Generate the project's `CLAUDE.md`

Write the file below into the project root, with every `{{ }}` replaced by the real values from
`TOKENS.md`. This generated file — not this bootstrap — is what governs the project from here on.

Keep the numbered-rule structure intact. It is what makes the rules quotable in review
("rule 6", "§3.1") instead of vague.

````markdown
# {{ Project Name }} — Global Base Rules

**This is the single source of truth for how every section of this project is built.**
When a Figma section / design is given, build it **exactly** as designed — but always using the
tokens, headings, buttons, spacing, colors and breakpoints defined below. Never invent a new
value if a token already exists.

```
{{ folder tree from Phase 4.1 }}
```

`vendor.css` is closed to section code. Every new section gets its **own** file in
`assets/css/sections/` — see §6.1.

---

## 0. Component Reference — `global.html`

`global.html` is the **living style guide**. Every ready-made typography and button component is
already built there, using the exact classes and tokens from `vendor.css`.

**Workflow for every new section:**
1. **Open `global.html` first.** Find the heading / paragraph / button that matches the design.
2. **Copy that exact markup**, then add the section's own BEM class alongside it.
3. Only if nothing matches, build something new — and **add it to `global.html` too**.

### 0.1 Page index — every new page gets a row
The first section of `global.html` is `.pages-nav`, a table of every page in the build.
**Creating a page and adding its row happen in the same commit.** Keep `--num` sequential and
zero-padded; Page Name is the human name from the design; Link text is the filename.

{{ list the components that exist in this project's global.html }}

---

## 1. Non-Negotiable Rules

1. **Design accuracy first.** Match the design pixel-for-pixel — layout, order, spacing, sizes,
   colors, states. Do not "improve" or re-arrange it.
2. **Check `global.html` before writing anything.** Reuse what is there; add anything new to it.
3. **Use standard heading tags.** One `<h1>` per page, never skip levels. If the visual size ≠ the
   semantic level, keep the correct tag and override the size with a `--fontsize-*` token.
4. **Paragraphs use `<p>`.** Global `p` = `{{ --fontsize-<p> }}` / `{{ --font-body }}`.
5. **Every value comes from a token.** No raw hex, no raw px font-sizes, no raw `font-weight`
   numbers in section CSS — use `--fontsize-*` and `--fW-*`.
6. **Every section gets its own parent class**, and every child element gets its own class.
7. **Write section CSS with native CSS nesting** under that one parent class (§6).
8. **Responsive only through the 7 fixed breakpoints** (§7). No custom breakpoints.
9. **No inline `style=""`** in production markup (`global.html` excepted).
10. **All motion is {{ animation library }}, attribute-driven** — no custom scroll JS, no entrance
    keyframes in section CSS (§8).
11. **Accessibility is part of "done"**: landmarks, `alt` on every image, `aria-label` on icon-only
    controls, visible focus, keyboard-usable interactions.
12. **Every new section gets its own CSS file** at `assets/css/sections/<section>.css`, linked after
    `vendor.css`.
13. **No icon fonts — every icon is an inline SVG** with `fill="currentColor"`.
14. **Section titles are always the `.section-title-wrap` block** — bare `<h2>`, no class, no `id`,
    and never any section CSS for the title (§3.1).
15. **Every new page gets a row in the `global.html` page index** (§0.1).

---

## 2. Colors (from `:root`)

{{ colour tables: Brand / Neutrals & Surfaces / Gradients / Role aliases,
   each row = Token · Value · Use }}

**Rule:** never write a hex in section CSS. If a design colour genuinely does not exist yet, add it
to `:root` first, then use it.

---

## 3. Typography

### Font families
{{ table: Token · Family · Used by }}

### Type scale tokens
Fixed: {{ list }}
Fluid (`clamp`, auto-scales): {{ table: Token · Range }}
Display (stepped down per breakpoint, see §7): {{ list }}

### Font weight tokens
{{ table: Token · Value · Family · Figma style it maps to }} — only weights this design uses.
Section CSS writes `font-weight: var(--fW-<name>)`, never a raw number. A weight with no token
yet is added to `:root` first.

### Line heights
`--bodyLh` = {{ }} (body) · `--lhTight` = {{ }} (all headings)

### Global heading defaults (already in `vendor.css` — do not duplicate)
{{ table: Tag · Size · Family · Weight }}

### 3.1 Section titles — always `.section-title-wrap`

```html
<div class="section-title-wrap">
    <span class="title-eyebrow">Eyebrow</span>   <!-- optional -->
    <h2>Section Heading</h2>
    <div class="section-title-desc">             <!-- only when the design has copy -->
        <p>Supporting copy.</p>
    </div>
</div>
```

- The `<h2>` is **bare** — no class, no `id`. Never `.<section>__title`.
- Drop `.section-title-desc` entirely when there is no copy.
- **Never write CSS for a section title.** The centring, gap, bottom margin, eyebrow style, desc
  measure and the orange `<span>` are all already handled.
- Because the `h2` has no `id`, give the `<section>` an **`aria-label`**, not `aria-labelledby`.
- Headings *inside* a component (card title, panel heading) keep their own BEM class — this rule is
  about section-level headings only.

---

## 4. Buttons & Links (global — reuse, never re-create)

{{ .btn base spec, variant table with default + hover, mobile behaviour }}
{{ .btn-link spec }}

### 4.1 Icons — inline SVG only
```html
<svg class="<section>__icon" width="20" height="20" viewBox="0 0 20 20" fill="none"
     xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="…" fill="currentColor" />
</svg>
```
`fill="currentColor"` (or `stroke="currentColor"` for outlined icons) so the icon tracks the
parent's `color`. Explicit `width`/`height` + matching `viewBox`. Decorative → `aria-hidden="true"`;
icon-only control → `aria-label`.

**The `.btn-link` arrow is the exception** — it is global, on the `::after`. A section writes no
arrow markup and no arrow CSS. Never `content: none` it.

---

## 5. Spacing & Layout

### Container
{{ --container / --gutter table }}

```html
<section class="about" id="about">
  <div class="container">…</div>
</section>
```

### Vertical rhythm
`--sectionGap` ({{ }}) is **always** the section's `padding-block`.
⚠️ `vendor.css` also sets `main section { margin-bottom: var(--sectionGap) }`, so the real gap
between two sections is **padding + {{ }} + padding**. Account for it before adding more space.

### Spacing scale
{{ --sp* list }}
Spacing between blocks is set by the **parent** (`gap`) or a single-direction `margin-bottom` on the
child. Never mix `margin-top` + `margin-bottom` on siblings.

### Radius / Shadow / Z-index / Motion
{{ token lists }}

---

## 6. Naming & CSS Authoring

### 6.1 One CSS file per section
`assets/css/sections/<section>.css` — filename = the block class, lowercase, hyphenated.
One file = one section = one top-level selector + that section's media queries. Nothing else.
Link it after `vendor.css`, in the order the sections appear on the page.
Every section file starts with:
```css
/* =================================================================== ABOUT section css =================================================================== */
```

### 6.2 Class naming — BEM, per section
```
.<section>                block (the section parent)
.<section>__<element>     element
.<section>--<modifier>    block modifier
.<section>__<el>--<mod>   element modifier
```
The `<section>` element carries the block class **and** a matching `id`. Every child that is
positioned, sized or coloured gets a class — nothing is styled by bare tag name inside a section
(except `p` inside a repeating card, where a class would be pure noise).

### 6.3 HTML skeleton every section follows
```html
<!-- ============ ABOUT ============ -->
<section class="about" id="about" aria-label="About {{ Project }}">
  <div class="container">
    <div class="section-title-wrap" data-mf-animation="fade-up">
      <h2>About Us</h2>
    </div>
    <div class="about__grid" data-mf-stagger-animation="fade-up" data-mf-stagger-gap="120">
      <article class="about__card">
        <span class="about__card-icon"><svg …>…</svg></span>
        <h3 class="about__card-title">Card Title</h3>
        <p class="about__card-text">Card copy.</p>
        <a class="btn-link btn-orange" href="#">Learn More</a>
      </article>
    </div>
  </div>
</section>
```
Semantic tags throughout. Every image gets `alt` + `width`/`height`; below-fold images get
`loading="lazy"`.

### 6.4 CSS — one nested block per section
```css
.about {
    padding-block: var(--sectionGap);

    & .about__grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: var(--g40);
    }

    & .about__card {
        padding: var(--s30);
        border: 1px solid var(--line);
        border-radius: var(--r-md);
        transition: var(--transition);

        &:hover { box-shadow: var(--shadow-lg); }
    }
}
```
One top-level selector per file. Prefix nested selectors with `&`. **Max 3 levels deep.** States
nest directly under the element they belong to, never in a separate block at the bottom.

### 6.5 Property order inside a rule
`position/inset` → `display/flex/grid` → `width/height` → `margin/padding` →
`background/border/radius/shadow` → `font/color/text` → `transition/transform/animation`

---

## 7. Breakpoints (the only ones allowed)

Mobile-first content, desktop-first media queries — always `max-width`, always `.98px`.

```css
@media (max-width: 1599.98px) { }   /* Large desktop */
@media (max-width: 1439.98px) { }   /* Desktop */
@media (max-width: 1365.98px) { }   /* Small desktop / large laptop */
@media (max-width: 1199.98px) { }   /* Laptop */
@media (max-width:  991.98px) { }   /* Tablet */
@media (max-width:  767.98px) { }   /* Mobile landscape / small tablet */
@media (max-width:  575.98px) { }   /* Mobile portrait */
```

### 7.1 What the global breakpoints already do
{{ the filled-in step-down table }}

Any layout using `.container`, `--gutter`, `--sectionGap`, `--g40` or the type tokens responds
automatically — **do not re-declare those values in a section.**

### 7.2 Where section responsive CSS goes
At the **bottom of that section's own file**, under a comment banner, ordered largest → smallest.
Only write a breakpoint the design actually changes at. Empty queries are not written.

---

## 8. Animation & sliders — {{ library }}

**Sliders / carousels = Swiper** (no Slick, no custom slider JS). Load the pinned CDN build on pages that use it:
`<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swiper@11.1.14/swiper-bundle.min.css">` (before `vendor.css`) and `<script src="https://cdn.jsdelivr.net/npm/swiper@11.1.14/swiper-bundle.min.js"></script>` (before `vendor.js`). Markup is `.swiper > .swiper-wrapper > .swiper-slide` (+ the section's own BEM classes). Config lives in `vendor.js`, guarded by `if (window.Swiper)`, and reads spacing from the tokens (`getComputedStyle(root).getPropertyValue('--s40')`). Arrows are the project's own `<button>`s wired through `navigation.prevEl/nextEl`.

## 8. Animation — {{ library }}

{{ setup: the CSS + JS CDN links, both required }}
{{ the attribute API: scroll animation, stagger, parallax, counter, ticker }}
{{ the full list of valid preset names — no others exist }}

### Animation rules
1. **Attributes only.** No custom scroll JS, no `IntersectionObserver`, no entrance keyframes in a
   section file. Hover/focus micro-transitions still use `--transition`.
2. Animation attributes live in the **HTML**, never in section CSS.
3. One animation per element — don't nest an animated element inside a stagger parent that targets it.
4. Prefer **stagger on the parent** over per-child delays.
5. Durations **400–900ms**, delays under **400ms**. A stagger over many children blows past that —
   animate the container as one block instead.
6. **Never animate above-the-fold LCP content** with a delay.
7. The library's own classes are **off-limits** — never select or override them.
8. Decorative motion must not carry meaning. The page must work with JS off.

---

## 9. Section Delivery Checklist

- [ ] Design matches the reference at every breakpoint
- [ ] `global.html` was checked first and its components reused
- [ ] Any genuinely new component was added to `global.html`
- [ ] A new page has its row in the `.pages-nav` table (§0.1)
- [ ] Section has its **own file** `assets/css/sections/<section>.css`, linked after `vendor.css`
- [ ] `vendor.css` untouched
- [ ] Section has its own block class **and** matching `id`; every child has a BEM class
- [ ] Correct semantic heading order; one `h1` per page
- [ ] Section title is `.section-title-wrap` — bare `h2`, no class, no `id`, no title CSS (§3.1)
- [ ] Section uses `aria-label` (not `aria-labelledby`)
- [ ] Zero raw hex, zero raw px font-sizes, zero magic numbers — tokens only
- [ ] `padding-block: var(--sectionGap)` on the section
- [ ] CSS is one nested block with `&`, max 3 levels, comment banner at the top
- [ ] Responsive queries at the bottom of the same file, largest → smallest
- [ ] Images have `alt` + `width`/`height`; below-fold images `loading="lazy"`
- [ ] Every icon is an inline `<svg>` with `currentColor` — no icon fonts
- [ ] Hover **and** `:focus-visible` states work; keyboard reachable
- [ ] Motion via attributes only; both library CSS and JS linked
- [ ] No inline `style` attributes
- [ ] No horizontal scroll at 320px
````

---

## PHASE 7 — Verify and hand over

1. Build **one real section** from the design as a proving run — ideally the header or hero, since
   it exercises type, colour, buttons, icons and responsive behaviour at once.
2. Screenshot it headless at **1600 / 900 / 375** and compare against the Figma frame.
   > Headless Chrome enforces a ~500px minimum window, so a 375px screenshot comes out **cropped,
   > not narrow**. To check true mobile, load the page in a 375px-wide `<iframe>` inside a wrapper
   > page and screenshot that instead.
3. Fix the drift, then report: what was detected, what was generated, what still needs the user's
   input (usually real copy, real images and real URLs).

---

## Guardrails — things that go wrong if you skip them

| Trap | What to do instead |
|---|---|
| Inventing a token because the design "probably" wants one | Only tokens that appear in the Figma buckets. Ask if unsure. |
| Naming type tokens `--fontsize-sm` / `--fontsize-lg` | Name == value: `--fontsize-24` is 24px. Relative names rot the moment a size is added. |
| Writing `font-weight: 600` in a rule | `font-weight: var(--fW-semibold)`. Raw numbers bypass the Figma-name → CSS-value mapping. |
| Copying Figma's `fontWeight` number straight into a token | Check what the loaded font file actually renders as that weight; set the token to that. |
| Writing section CSS into `vendor.css` "just this once" | One file per section. No exceptions — this is how the global file stays reviewable. |
| A `--x-dark` token aliased to `--x` | A hover token that equals its base produces no visible change. Give it a real darker value. |
| Re-styling a section title | `.section-title-wrap` handles it. A `__title` rule is a bug, not a customisation. |
| Copying a hex from Figma into a section file | Add it to `:root` first, then reference the token. |
| Custom breakpoints because "the design breaks at 1100" | Use the nearest of the 7. Adjust the layout, not the breakpoint list. |
| Stagger across 20+ children | Total delay blows past 400ms. Animate the container as one block. |
| Building page 2 before `global.html` exists | The style guide is what stops page 2 from re-inventing page 1. |
| Skipping the Phase 3 approval gate | Every later file is built on those numbers. Confirm once, cheaply. |
