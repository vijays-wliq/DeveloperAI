---
name: figma-to-html
description: Convert Figma designs into production-ready HTML/CSS, React components, or WordPress templates. Use this skill whenever the user shares a Figma URL, Figma screenshot, or asks to convert, build, implement, or code up a Figma design into HTML or any frontend format. Trigger on phrases like "convert this Figma", "build this design", "make this Figma into code", "implement this mockup", "turn this design into HTML/React/WordPress", or any time a Figma link or exported design image is provided alongside a request to produce frontend code. Even if the user just pastes a Figma URL without further instruction, use this skill.
---

# Figma to HTML Skill

Converts Figma designs into clean, production-ready frontend code. Handles Figma share links (via MCP), uploaded screenshots/exports, and design context from the Figma MCP integration.

---

## Step 1: Gather the Design Input

Determine what input has been provided:

| Input Type | How to Handle |
|---|---|
| **Figma URL** | Use the Figma MCP tool `get_design_context` to extract design data — components, layout, colors, typography, spacing |
| **Screenshot / exported image** | Analyze visually; extract layout structure, color palette, font sizes, spacing, component hierarchy |
| **Figma design context already in chat** | Proceed directly to Step 2 |

If a Figma URL is provided, always call `get_design_context` first. Do NOT guess at design details — extract them.

---

## Step 2: Determine Output Format

If the user hasn't specified, ask once:

> "Should I output this as a **standalone HTML/CSS file**, a **React component**, or a **WordPress block/template**?"

**Default if not specified**: Standalone HTML/CSS file.

If the user is from a WordPress agency context (e.g., mentions WP, blocks, ACF, Elementor), default to WordPress-compatible HTML with ACF field hooks where appropriate.

---

## Step 3: Analyze the Design

Before writing any code, extract and document:

- **Layout structure**: Grid, flexbox, columns, sections, nesting
- **Typography**: Font families, weights, sizes, line heights, letter spacing — use exact values from Figma where available
- **Color palette**: Extract exact hex/rgba values, identify primary, secondary, background, text colors
- **Spacing system**: Padding, margin, gap values — note if a consistent scale is used (e.g., 8px grid)
- **Components**: Identify repeating elements (cards, buttons, navs, modals) and build them as reusable units
- **States & interactions**: Hover, focus, active states — note them and implement where practical
- **Responsive behavior**: Note any mobile/tablet frames in Figma; implement breakpoints accordingly

Do not skip this step. Even a brief mental model prevents mismatched output.

---

## Step 4: Write the Code

### Output Standards (all formats)

- **Semantic HTML**: Use `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<footer>` appropriately
- **No inline styles** unless unavoidable (e.g., dynamic values)
- **CSS custom properties** for colors, fonts, and spacing: `--color-primary: #1A1A2E;`
- **BEM-style class naming** for standalone HTML: `.card__title`, `.hero__cta`
- **Pixel-accurate spacing**: Match Figma values exactly where readable
- **Web-safe font loading**: Use Google Fonts `@import` or `<link>` for any non-system fonts
- **Images**: Use `<img>` with descriptive `alt` text; use placeholder URLs (`https://placehold.co/WxH`) if assets aren't provided
- **Accessibility**: `aria-label` on icon buttons, proper heading hierarchy, sufficient color contrast

### Format-Specific Rules

#### Standalone HTML/CSS
- Single `.html` file with embedded `<style>` block
- CSS at top inside `<style>`, HTML below
- Include `@media` breakpoints for mobile (≤768px) and tablet (≤1024px) if design implies responsive layout
- External dependencies via CDN only (no build tools)

#### React Component
- Functional component with hooks
- Tailwind CSS utility classes preferred; fallback to CSS Modules if layout is complex
- Props for any dynamic content (text, images, links)
- Default export with sensible default props
- No required external state unless the component clearly needs it

#### WordPress Block / Template
- Use standard WordPress template hierarchy naming (`page-about.php`, `template-parts/hero.php`)
- ACF field wrappers where content is clearly editable: `<?php the_field('hero_title'); ?>`
- Enqueue styles in `functions.php` snippet — provide the snippet as a comment block at the bottom
- Use `get_template_part()` for repeated components
- BEM class naming compatible with common WP themes

---

## Step 5: Deliver the Output

1. **Write the code** to `/mnt/user-data/outputs/` with a descriptive filename:
   - `hero-section.html`
   - `PricingCard.jsx`
   - `template-parts/hero.php`

2. **Present the file** using `present_files`

3. **Include a short implementation note** covering:
   - Any fonts or dependencies to load
   - Placeholder images that need replacing
   - Any Figma values that couldn't be extracted and were estimated
   - Responsive breakpoints implemented

---

## Quality Checklist

Before delivering, verify:

- [ ] Colors match Figma palette (no guessed defaults)
- [ ] Font families and weights are correctly applied
- [ ] Spacing values reflect the Figma layout
- [ ] Components are modular and reusable
- [ ] Semantic HTML is used throughout
- [ ] At least one responsive breakpoint is implemented if the design is a full-page layout
- [ ] No inline styles except where unavoidable
- [ ] Images have alt text
- [ ] File is saved to `/mnt/user-data/outputs/`

---

## Notes on Figma MCP Usage

When using the Figma MCP:

- Call `get_design_context` on the node or frame — not the full file if you only need one section
- Use `get_screenshot` to visually verify a section if the design context is ambiguous
- If `get_variable_defs` is available, use it to pull exact design token values (colors, spacing, typography)
- Do NOT use `get_metadata` as the primary source — always prefer `get_design_context`

---

## Common Pitfalls to Avoid

- **Don't invent design details**: If a value isn't in the Figma data or image, note it as an estimate
- **Don't use generic fonts** (Inter, Arial, Roboto) unless Figma explicitly uses them
- **Don't flatten components**: Build cards, navs, buttons as separate reusable blocks
- **Don't ignore mobile**: Even if no mobile frame exists, implement sensible stacking behavior
- **Don't use JavaScript for layout**: CSS Grid and Flexbox handle 95% of layouts without JS
