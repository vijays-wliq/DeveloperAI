# TOKENS-STANDARD — agency default token system

Single reference for the token **names**, **scale** and **breakpoint behaviour** every new project
starts from. Source: the agency token sheet (Font Style / Spacing Style / Colors / Container),
extended to the **seven Burke breakpoints** so it matches the Burke `CLAUDE.md` rules.

What is fixed vs per-project:

| Fixed for every project | Detected per project (Phase 1A → Phase 3 approval) |
|---|---|
| Font-size scale names + step-downs | Colours (names by role, hex from the design) |
| Spacing scale names + step-downs | Font families and which weights exist (`--fW-*`) |
| Breakpoints, the *mechanism* (`--container`, `--gutter`, `--container-pad` tokens) | **Container width, gutter and container side padding** (design-specific), radii, shadows, gradients |
| Line-height per size | Which size maps to which tag (h1–h6/body), if the design differs |

Ready-to-use CSS: `../templates/global-tokens.css`.

---

## 1. Breakpoints (seven, desktop-first, `max-width`, always `.98`)

| Query | Sheet column it follows | Notes |
|---|---|---|
| (default) | **Desktop** | 1920 artboard |
| ≤ 1599.98 | Desktop | container step-down only |
| ≤ 1439.98 | Desktop | container step-down only |
| ≤ 1365.98 | **Laptop – 1366** | first font/spacing step |
| ≤ 1199.98 | Laptop | **inherits Laptop** values; container step-down |
| ≤ 991.98 | **Tablet – 1024** | the sheet says "1024"; the Burke rule uses 991.98 — we use **991.98** |
| ≤ 767.98 | **Mobile – 767** | |
| ≤ 575.98 | Mobile | **inherits Mobile**; gutter 20 |

The sheet defines only four columns. The extra breakpoints (1599.98, 1439.98, 1199.98, 575.98)
**inherit the nearest larger sheet column** — no values were invented for them. A section may
override at any of the seven when its design genuinely changes there (section CSS, bottom of file).

## 2. Font size (name == desktop px)

Explicit steps per breakpoint — **no `clamp()`**. Blank sheet cells = same as the column to the left.

> **Desktop = Figma exactly (user rule).** The scale below is the default for the tablet / mobile
> step-downs. If the Figma desktop uses a size that is not in this table (e.g. 72), keep 72 on desktop
> (`--fontsize-72`) and propose its Laptop / Tablet / Mobile steps in the Phase 3 typography table.

| Token | Tag | Line height | Family | Desktop | Laptop ≤1365 | Tablet ≤991 | Mobile ≤767 |
|---|---|---|---|---|---|---|---|
| `--fontsize-120` | H1 | 1.085 | display | 120 | 80 | 60 | 60 |
| `--fontsize-80`  | H2 | 1.13  | display | 80  | 60 | 40 | 40 |
| `--fontsize-60`  | H3 | 1.16  | display | 60  | 50 | 30 | 30 |
| `--fontsize-50`  | H4 | 1     | display | 50  | 40 | 28 | 24 |
| `--fontsize-40`  | H5 | 1.25  | display | 40  | 36 | 24 | 20 |
| `--fontsize-30`  | H6 | 1.34  | body    | 30  | 26 | 22 | 18 |
| `--fontsize-24`  | —  | 1.42  | body    | 24  | 22 | 20 | 16 |
| `--fontsize-20`  | body | 1.5 | body    | 20  | 20 | 18 | 16 |
| `--fontsize-18`  | body-small | 1.55 | body | 18 | 18 | 18 | 16 |
| `--fontsize-16`  | body-xs | 1.25 | body  | 16  | 16 | 16 | 16 |

Notes
- The tag column is the **agency default mapping**. Phase 2 may remap tags to what the design
  actually uses (e.g. Burke's h1/h2 are 60px) — record the remap in the project's `TOKENS.md`.
- `--fontsize-14` is not in the sheet. Add it per project only if the design uses 14px
  (Burke does: 14 / 13 / 12 / 11 at desktop / ≤1199 / ≤991 / ≤767 — from the old Burke rules).
- Display family in the sheet: **Tobi Pro Heavy** (H1–H5); body family: **Neue Kabel**. These are
  Burke's fonts — families are per project.

## 3. Spacing (name == desktop px)

Blank cell = same as Desktop (not redeclared).

| Token | Desktop | Laptop ≤1365 | Tablet ≤991 | Mobile ≤767 |
|---|---|---|---|---|
| `--s150` | 150 | 100 | 80 | 60 |
| `--s100` | 100 | 80  | 80 | 60 |
| `--s80`  | 80  | 60  | 50 | 40 |
| `--s50`  | 50  | —   | 40 | 40 |
| `--s40`  | 40  | —   | 40 | 30 |
| `--s30`  | 30  | —   | 30 | 20 |
| `--s20`  | 20  | —   | 20 | 20 |
| `--s10`  | 10  | —   | 10 | 10 |

Always also emit `--s4`, `--s8`, `--s15` (constant; small gaps turn up later — Phase 2.6 rule).
Aliases: `--sectionGap: var(--s100)`, `--sectiongapHalf: var(--s50)`.
The old `--sp*` names (Burke-Demo) map 1:1: `--sp30` → `--s30`.

> **Snapping rule:** design values near a standard step (≈≤5px, e.g. 8→10, 90→100) use the standard token;
> far/one-off values and any change are confirmed with the user first (see PROJECT-BOOTSTRAP §2.6).

## 4. Container — PER PROJECT (detected from the design)

The token **names** and the mechanism are standard; the **numbers are not**. Container width, page
gutter and the container's left/right padding differ by project/design (the agency sheet's
`1720 / 24px` and Burke's `1920 − 2×100` are just two examples). Never copy them blindly.

| Token | Meaning | Burke | Agency sheet |
|---|---|---|---|
| `--container` | outer width of the page wrapper (widest artboard) | 1920 | — |
| `--gutter` | page-edge side padding | 100 | — |
| `--container-pad` | the section container's own left/right padding | *(none detected yet)* | 24 |
| content width | `calc(var(--container) - 2 * var(--gutter))` | 1720 | 1720 |

How to detect (Phase 1A/2, from `design.json` / `clean.json`):
1. `--container` = width of the widest top-level artboard (e.g. 1920).
2. Content width = width of the widest content block inside a section (the section's main wrapper).
3. `--gutter` = (`--container` − content width) / 2, i.e. the left edge of that wrapper.
4. `--container-pad` = `paddingLeft`/`paddingRight` on the section's inner container frame
   (auto-layout), when the design has one; if it is absent or 0, set `--container-pad: 0` or omit it.
5. Look at **several** section frames; if they disagree, report the values and ask at Phase 3.
   Tablet/mobile artboards give the responsive steps; otherwise inherit the largest-column rule
   in §1 and flag them as "inferred".

Responsive steps for `--container` / `--gutter` / `--container-pad` come from the project's own
artboards. Burke's steps (1845 · 1765 · 1615 · 1460 · 960 · 100 %; gutter 100 → 50 → 30 → 20) are an
example only and live in `examples/burke/`. The exact `.container` rule (how pad and gutter combine)
is fixed once in `vendor.css` at Phase 4 and recorded in the project `CLAUDE.md`.

## 5. Colours (per project — names by role; Burke values shown)

| Token | Hex | Role |
|---|---|---|
| `--white` | `#FFFFFF` | surfaces |
| `--darkGray` / `--ink` | `#151515` | body text |
| `--purple` / `--primary` | `#6A1E74` | brand primary |
| `--darkPurple` | `#3E1051` | top bar, footer, hover |
| `--lightPurple` | `#873299` | gradient end |
| `--beige` | `#FFFBF9` | page background |
| `--darkBeige` | `#F5F1F0` | bands, cards |
| `--green` | `#89B66D` | badge |
| `--orange` | `#F15A29` | accent |

⚠ The sheet's `--lightPurple` is `#873299`; the Burke-Demo `TOKENS.md` has `#863399`. The
**sheet wins**; confirm at Phase 3. The Burke `CLAUDE.md` literal names (`--purple-dark` …) are
replaced by the sheet's camelCase names; keep both as aliases if existing CSS uses them.

## 6. Font weights

Per Phase 2.3b of the bootstrap: tokens come from the `(family, weight)` pairs the design uses
(`--fW-regular` 400 … `--fW-black` 900), Figma number ≠ always the CSS number. **Burke only:**
Figma "Medium" (500) → CSS 600 for Neue Kabel (`--fW-kabel-medium: 600`).
