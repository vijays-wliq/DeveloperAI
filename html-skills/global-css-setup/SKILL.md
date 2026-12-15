---
name: global-css-setup
description: "Use this skill whenever starting a new frontend project from a Figma design file. Covers extracting design tokens (colors, typography, spacing, breakpoints, container), setting up global.css with CSS custom properties in :root, responsive media query overrides, base reset, heading styles, and utility classes. Triggers for: new project setup, Figma to CSS, global stylesheet, design tokens, :root variables, CSS custom properties."
---

# Global CSS Project Setup — SKILL

## Purpose
This skill defines the **standard process and file format** for setting up a new frontend project's global stylesheet system from a Figma design file.  
Follow this every time you start a new project to ensure consistent, scalable, token-based CSS architecture.

---

## Stack Assumptions
- HTML5 + CSS3 / SCSS
- WordPress Theme (custom) or static HTML
- Design source: Figma
- No CSS framework (vanilla custom properties)

---

## Step 1 — Extract Figma Tokens

Before writing any CSS, extract these 5 token categories from Figma:

| # | Category       | What to collect                                                  |
|---|----------------|------------------------------------------------------------------|
| 1 | **Colors**     | All color styles → variable name + hex value                     |
| 2 | **Typography** | Font family, size per heading/body level, line-height            |
| 3 | **Spacing**    | Section/component spacing scale values                           |
| 4 | **Breakpoints**| All responsive sizes (desktop, laptop, tablet, mobile)           |
| 5 | **Container**  | Max-width + side padding                                         |

> Tip: Use Figma's "Inspect" panel or export a design token JSON to map these values.

---

## Step 2 — File Structure

Create this folder structure for every new project:

```
/assets/
  css/
    global.css          ← :root tokens + reset + base typography
    typography.css      ← (optional) heading/body utility classes
    spacing.css         ← (optional) utility spacing classes
    components/
      header.css
      footer.css
      buttons.css
      ...
```

> For SCSS projects, rename `.css` → `.scss` and use `@forward` / `@use` in a `main.scss` entry file.

---

## Step 3 — global.css Structure

Always build `global.css` in this exact order:

```css
/* 1. Google Fonts @import              */
/* 2. :root — Colors                   */
/* 3. :root — Typography (desktop)     */
/* 4. :root — Spacing (desktop)        */
/* 5. :root — Container                */
/* 6. Base Reset                       */
/* 7. Body defaults                    */
/* 8. Base heading + paragraph styles  */
/* 9. @media breakpoint overrides      */
/* 10. Utility classes (optional)      */
```

---

## Step 4 — :root Token Template

Copy this shell and fill in values from Figma:

```css
/* ============================================================
   [PROJECT NAME] — Global Stylesheet
   Source: [Figma File URL]
   Breakpoints: [e.g. 1366 | 1024 | 767]
   ============================================================ */

@import url('https://fonts.googleapis.com/css2?family=[FONT_1]&family=[FONT_2]&display=swap');

:root {

  /* --- Colors --- */
  --white:           #FFFFFF;
  --black:           #000000;
  /* Add project colors below */
  --primary:         #000000;   /* Replace with brand primary */
  --primary-dark:    #000000;   /* Hover / darker shade */
  --secondary:       #000000;   /* Secondary brand color */
  --accent:          #000000;   /* CTA / highlight */
  --accent-hover:    #000000;   /* CTA hover state */
  --bg-light:        #F5F5F5;   /* Light section background */
  --bg-dark:         #111111;   /* Dark section background */
  --text-primary:    #333333;   /* Body text */
  --text-secondary:  #666666;   /* Muted text */
  --placeholder:     #999999;   /* Input placeholder */
  --border-color:    #E0E0E0;   /* Borders / dividers */
  --box-shadow:      #CCCCCC;   /* Shadow color */


  /* --- Typography — Heading Font --- */
  --font-heading:    'Font Name', serif;

  --fontsize-h1:     48px;   /* line-height: 1.2  */
  --fontsize-h2:     36px;   /* line-height: 1.28 */
  --fontsize-h3:     30px;   /* line-height: 1.39 */
  --fontsize-h4:     24px;   /* line-height: 1.4  */
  --fontsize-h5:     20px;   /* line-height: 1.5  */
  --fontsize-h6:     18px;   /* line-height: 1.5  */


  /* --- Typography — Body Font --- */
  --font-body:       'Font Name', sans-serif;

  --P-xl:            22px;   /* line-height: 1.6  */
  --P-lg:            20px;   /* line-height: 1.6  */
  --P-md:            18px;   /* line-height: 1.56 — default body */
  --P-sm:            16px;   /* line-height: 1.5  */
  --P-xs:            14px;   /* line-height: 1.43 */


  /* --- Typography — Accent / Display Font (if any) --- */
  --font-accent:      'Font Name', cursive;
  --fontsize-display: 80px;  /* Hero / large display text */


  /* --- Spacing --- */
  --s160:            160px;
  --s120:            120px;
  --s100:            100px;
  --s80:             80px;
  --s60:             60px;
  --s40:             40px;
  --s20:             20px;
  --s10:             10px;


  /* --- Container --- */
  --container:       1300px;
  --container-pad:   30px;

}
```

---

## Step 5 — Responsive Breakpoint Overrides

Override only the tokens that change at each breakpoint. Keep this pattern:

```css
/* Laptop */
@media (max-width: 1366px) {
  :root {
    --fontsize-h1:      40px;
    --fontsize-display: 64px;
    --s120:             100px;
    --s100:             80px;
  }
}

/* Tablet */
@media (max-width: 1024px) {
  :root {
    --fontsize-h1:      36px;
    --fontsize-display: 52px;
    --s120:             80px;
    --s100:             60px;
    --s80:              40px;
    --s60:              30px;
  }
}

/* Mobile */
@media (max-width: 767px) {
  :root {
    --fontsize-h1:      28px;
    --fontsize-h2:      24px;
    --fontsize-display: 40px;
    --P-md:             16px;
    --P-lg:             18px;
    --s120:             40px;
    --s100:             40px;
    --s80:              40px;
    --s60:              30px;
    --s40:              20px;
    --container-pad:    20px;
  }
}
```

> Standard breakpoints: **1366px** (laptop) → **1024px** (tablet) → **767px** (mobile).  
> Add extras (e.g. 1200px, 480px) only if Figma designs require it.

---

## Step 6 — Base Reset & Body Defaults

Always include after `:root`:

```css
*, *::before, *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html {
  font-size: 100%;
  -webkit-text-size-adjust: 100%;
  scroll-behavior: smooth;
}

body {
  font-family: var(--font-body);
  font-size: var(--P-md);
  line-height: 1.56;
  color: var(--text-primary);
  background-color: var(--white);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

img, video {
  max-width: 100%;
  height: auto;
  display: block;
}

a {
  color: var(--primary);
  text-decoration: none;
}

a:hover {
  color: var(--primary-dark);
}
```

---

## Step 7 — Base Heading & Container Styles

```css
h1 { font-family: var(--font-heading); font-size: var(--fontsize-h1); line-height: 1.2;  }
h2 { font-family: var(--font-heading); font-size: var(--fontsize-h2); line-height: 1.28; }
h3 { font-family: var(--font-heading); font-size: var(--fontsize-h3); line-height: 1.39; }
h4 { font-family: var(--font-heading); font-size: var(--fontsize-h4); line-height: 1.4;  }
h5 { font-family: var(--font-heading); font-size: var(--fontsize-h5); line-height: 1.5;  }
h6 { font-family: var(--font-heading); font-size: var(--fontsize-h6); line-height: 1.5;  }

p  { font-family: var(--font-body); font-size: var(--P-md); line-height: 1.56; }

.container {
  max-width: var(--container);
  padding-inline: var(--container-pad);
  margin-inline: auto;
  width: 100%;
}
```

---

## Step 8 — Utility Classes (Optional but Recommended)

```css
/* Spacing */
.py-s120 { padding-block: var(--s120); }
.py-s100 { padding-block: var(--s100); }
.py-s80  { padding-block: var(--s80);  }
.py-s60  { padding-block: var(--s60);  }
.py-s40  { padding-block: var(--s40);  }
.py-s20  { padding-block: var(--s20);  }

.pt-s80  { padding-top:    var(--s80); }
.pb-s80  { padding-bottom: var(--s80); }
.mt-s40  { margin-top:     var(--s40); }
.mb-s40  { margin-bottom:  var(--s40); }

/* Text Colors */
.text-primary   { color: var(--primary) !important; }
.text-white     { color: var(--white) !important;   }
.text-accent    { color: var(--accent) !important;  }

/* Backgrounds */
.bg-white       { background-color: var(--white);   }
.bg-light       { background-color: var(--bg-light);}
.bg-dark        { background-color: var(--bg-dark); }
.bg-primary     { background-color: var(--primary); }
```

---

## Rules — Always Follow

| Rule | Detail |
|------|--------|
| ✅ Always use `var()` | Never hardcode `px` values in components |
| ✅ Tokens in `:root` only | Define once, reference everywhere |
| ✅ Responsive via token override | Override token values in `@media`, not in component styles |
| ✅ Desktop-first base | Base = desktop values, override down to mobile |
| ✅ Comment every section | Use clear section headers in CSS for easy navigation |
| ❌ No inline styles | Keep all styles in CSS files |
| ❌ No magic numbers | Every value must trace back to a `:root` token |

---

## New Project Checklist

- [ ] Figma file reviewed — all 5 token categories extracted
- [ ] `global.css` created with `:root` tokens (colors, typography, spacing, container)
- [ ] Google Fonts imported (heading + body + accent if needed)
- [ ] Responsive `@media` blocks added (1366, 1024, 767)
- [ ] Base reset + body defaults applied
- [ ] `.container` class defined
- [ ] Base `h1–h6` and `p` styles set
- [ ] Utility spacing + color classes added
- [ ] No hardcoded `px` values in components — all `var()` references
- [ ] Cross-browser tested: Chrome, Firefox, Safari, Edge

---

## Reference — AMI Website (Real-World Example)

Use the AMI project values as a concrete example of how to fill in the template above.

| Token            | AMI Value                              |
|------------------|----------------------------------------|
| `--primary`      | `#004B91` (blue)                       |
| `--accent`       | `#E68922` (orange)                     |
| `--font-heading` | `Noto Serif`                           |
| `--font-body`    | `Nunito Sans`                          |
| `--font-accent`  | `Architects Daughter`                  |
| `--fontsize-h1`  | `48px` → 40 → 40 → `30px` mobile      |
| `--P-md`         | `18px` → 18 → 18 → `16px` mobile      |
| `--s120`         | `120px` → 100 → 80 → `40px` mobile    |
| `--container`    | `1300px` + `30px` padding              |
