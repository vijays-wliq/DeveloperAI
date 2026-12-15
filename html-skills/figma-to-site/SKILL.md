---
name: figma-to-site
description: Start a new Figma-to-front-end project the agency way — extract exact design data from the open Figma file through the figma-unlimited plugin (no REST/MCP quota, no token), normalise it into the standard token system, get approval, then scaffold vendor.css, global.html and a project CLAUDE.md. Use at the start of any new project that has a Figma design, when the user shares a Figma link/frame, or says "new project", "bootstrap", "set up tokens/global CSS", "extract design from Figma", "export this frame".
---

# figma-to-site

Turns a Figma design into a token-driven HTML starter plus the project's `CLAUDE.md`
(the project's law). Downstream, `html-to-wordpress` converts the finished HTML to WordPress/Elementor.

## Read first
- `references/PROJECT-BOOTSTRAP.md` — the phase-by-phase procedure (Phase 0 → 7). **Follow it.**
- `references/TOKENS-STANDARD.md` — fixed token names, scale, step-downs, 7 breakpoints.
- `templates/global-tokens.css` — the standard tokens as CSS (swap colours/fonts/weights per project).
- `examples/burke/` — a finished `CLAUDE.md` and `TOKENS.md` (older `--sp*` naming; use as a model of tone and structure, not as token names).

## Flow
0. **Already have exported frames?** If the project has a `design/` folder (or the user points to a folder) with `<frame>_<id>/design.json` sub-folders, use those directly (no PDF, no plugin). Search recursively for `design.json`; every folder that has one is a frame. Connect the plugin only for what is missing.
1. **Phase 0** — `get_board_info`. Plugin not connected → ask the user to open the file in Figma
   **desktop** and run *Plugins → Development → Figma Unlimited MCP*. No file key / token is needed.
   Never run it against a client's final design file for *demo* purposes; read/export only.
2. **Phase 1A** — `export_design` per frame (1–3 ids per call) → `~/figma-exports/<file>/<frame>_<id>/`.
   Then `node ~/.claude/skills/figma-to-site/scripts/extract-buckets.mjs ~/figma-exports/<file>`.
2b. **check-fonts** — `node ~/.claude/skills/figma-to-site/scripts/check-fonts.mjs <export> --fonts-dir <Fonts> --styleguide "…"`; unresolved fonts go to the user (BOOTSTRAP §2.2a).
3. **Phase 2–3** — normalise into `TOKENS.md` using the standard. Before any global style: analyse ALL frames, then show the **typography confirmation table** (Use · Figma value · count/frames · your suggestion · why · confirm; BOOTSTRAP Phase 3 item 6). **Stop for the user's approval.**
4. **Phase 4–6** — scaffold `vendor.css` (start from `templates/global-tokens.css`), `global.html`, `CLAUDE.md`.
5. **Build sections** per the generated `CLAUDE.md`; compare against `preview.png` / `export_image`.
6. **QA** — use the `playwright-ui-testing` / `run-page-qa` skills.
7. **WordPress** — hand over to `html-to-wordpress`.

## Overlap with existing skills (don't duplicate rules)
`global-css-setup`, `figma-to-html`, `html-to-elementor`, `wordpress-master` already exist. This skill
**supplies the data source (plugin export) and the token standard**; where those skills say "call
`get_design_context`", prefer `export_design` (no quota). If a rule conflicts, `TOKENS-STANDARD.md` and
the project `CLAUDE.md` win.

## Gotchas
- **Container width, gutter and container side padding vary by project/design.** Detect them from the
  frames (`TOKENS-STANDARD.md` §4) and confirm at Phase 3; the scale/steps for fonts and spacing are the
  standard, these are not.
- Padding keys are absent in the JSON when 0.
- Figma `fontWeight` ≠ always the CSS weight the webfont renders (Burke: Neue Kabel Medium 500 → CSS 600).
- Icons are detected heuristically (vector-only ≤256px, or named icon/logo/arrow…): review `icons/`.
- Image files are real PNG/JPG/WebP named by Figma hash; `assets-index.json` says which layer uses each.
- **Nothing may be skipped:** after every export run `node ~/.claude/skills/figma-to-site/scripts/verify-export.mjs <export folder>`; fix every MISSING image/SVG (retry, smaller parts, or `export_image` at scale 2 saved into `images/`) until it prints COMPLETE. A timeout = retry, never skip. Images are original Figma files (do not re-export at 2x; LOW-RES → ask the designer). The export summary shows `INCOMPLETE` when icons/images were not exported.
- Large frames (Home ≈ 10 000px): `export_design` times out after 30 s. Export section by section (one big frame per call, ≤3 small ones), `outDir` = a scratch folder, then reuse the earlier full `design.json`. Never re-export what already exists — check `images/`, `icons/`, `preview.png` first and fetch only what is missing.
- Some image fills are not exported (library / video thumbnails → `images: 0`). Render the node with `export_image` (returns a PNG, saved under the session tool-results folder) and use that.
- Image fills with `imageTransform` / STRETCH are cropped windows: crop to `[tx, ty, tx+a, ty+d]` of the source (PIL) instead of using the whole file; transparent PNGs must stay RGBA.
- Font **files** are not exported; run `check-fonts`, ask the user for unresolved ones; files go to `html/assets/fonts/`.
- Interactions: read `interactions` / `transitionNodeID` / `scrollBehavior` in design.json, export the variant nodes and diff them (BOOTSTRAP §2.6b). `export_design` `outDir` accepts `~`.
- Each section owns its padding — no `gap`/margin on `<main>` (BOOTSTRAP §2.6d). Sliders = Swiper (§8). Responsive rules incl. no fixed column widths, min-height desktop-only, scale icons/logos, no full-width buttons, centred slider arrows: §2.6c.
- Spacing between siblings = parent `gap`, not margins (§2.6). Responsive conventions: §2.6c.
- Spacing: snap near-standard values (≈≤5px) to the agency scale; ask the user about anything far or any change.
- Very large frames may be slow; export section by section.
