# Figma QA — self-QA → fix → re-test loop

This folder adds two **measured** checks to the Figma → HTML → Elementor workflow. They replace
"compare side by side and judge by eye".

| Check | What it measures | Gate |
|---|---|---|
| **Visual match** | Compares a screenshot of the page with the Figma render, block by block (32×32px): colour and contrast. It catches a wrong photo, a missing overlay or text hidden under an image, a wrong background, a too-bright texture and wrong button colours. The measured check misses all of these. A heat-map shows red where the page differs. | Every section **≥ 85%** |
| **Figma match** | Every Figma text, button and image is found on the built page. The check compares position, size, font size, weight, line height, family, colour and button background against the Figma frame. | Page **≥ 90%**, every section **≥ 85%** |
| **Responsive** | At 1920 / 1366 / 1024 / 768 / 375 / 320 it checks for sideways scroll, elements outside the viewport, clipped text, collapsed images, small text, small tap targets and wrapping buttons. | No sideways scroll, **0 severe** issues; warnings reviewed |
| **Menu** | At every width: finds the menu toggle (tablet/mobile) or the inline menu (desktop). Toggle on screen and visible on its background; it opens the menu (real click); items readable on the panel; no sideways scroll while open; Escape / toggle closes it. Desktop: a real mouse hover on the first top item with a sub-menu must show it, readable and on screen; every chevron/icon in the open panel sits on its item's text line; no item in the theme's default link colour. | **0 critical** (hidden or off-screen toggle, menu that does not open, unreadable items, open menu scrolls sideways, unreadable dropdown, dropdown rows broken) |
| **Semantics** | What the page *is*, not how it looks: header/footer from Theme Builder templates and rendered once (Elementor stage), menu / footer link text is a link, phone and e-mail are `tel:` / `mailto:`, the logo links home, social icons are links, no Button widget without a surface, no language switcher faked as text, `#` links listed, **no link inside a link** (critical: the browser splits it, rows break and text loses its colour; checked in the raw HTML and the DOM), **no link text in the theme's default link colour** while its widget sets another colour (major). Works on the HTML build too (its `<header>` / `<footer>`). | **0 critical**; majors fixed before handover |
| **Links** | Every link on the page: placeholders (`#`), missing anchors, malformed mailto/tel, and every http(s) link requested for 404 / 5xx. | No broken internal link |
| **Accessibility (basic)** | html lang, exactly one h1, heading levels, image alt, link/button names, form labels, duplicate ids, text contrast on solid backgrounds. | Reported; not a gate |

Every finding gets a **severity** (critical / major / minor) and a **rule id**, and the report
opens with a **Figma Match Score**: structure, content, typography, spacing, buttons, images,
visual, desktop, tablet, mobile, links, overall.

Both checks run in one command, headless, on the Chrome or Edge already installed. There is
**no `npm install`**; you need Node 22 or newer.

| File | Purpose |
|---|---|
| `run-qa.mjs` | The runner. It opens the page at every width, settles it, runs both checks and writes the report. |
| `figma-ir.mjs` | Turns the Figma frame JSON into `<page>.expect.json` (what the page should measure). |
| `match-score.js` | The Figma match check (runs inside the page). |
| `responsive-qa.js` | The responsive check (runs inside the page). |
| `a11y-links.js` | Accessibility + link inventory (runs inside the page; the runner requests the links). |
| `menu-qa.js` | The menu check (runs inside the page; the runner clicks and hovers for real). |
| `semantics.js` | The semantics check (runs inside the page, at the widest width). |
| `browser-qa.js` + `make-console-qa.mjs` | The console route for drafts (§4): one pasted file runs every check at every width in your logged-in browser. |
| `qa-loop-report.mjs` | First run vs re-test → loop report (initial %, issues by severity, fixes, re-test %, what's left) + project metrics; `--aggregate` across projects. |

---

## 1. Once per page: Figma expectations

You need the frame's node JSON from the Figma REST API. Use a personal access token, kept in an
environment variable. **Never write the token into a file or into chat.**

```powershell
$env:FIGMA_TOKEN = Read-Host "Figma token"      # once per terminal
curl.exe -s -H "X-Figma-Token: $env:FIGMA_TOKEN" "https://api.figma.com/v1/files/<fileKey>/nodes?ids=<nodeId>" -o qa/figma/home.figma.json
node qa/figma-ir.mjs qa/figma/home.figma.json --frame <nodeId> --out qa/figma --name home
```

- `<fileKey>` is the part after `/design/` in the Figma URL.
- `<nodeId>` is `node-id=1-572` in the URL, written as `1:572`.

Only `qa/figma/home.expect.json` is used. You can ignore the other files the command writes.

If the design has **tablet or mobile frames**, do the same for each one, e.g. `home-768.expect.json`
and `home-375.expect.json`. Each frame is then scored at its own width, so tablet and mobile get
a real % score too. Without them, tablet and mobile are covered only by the responsive check.

Also save the **Figma render** of each frame as `qa/figma/home.jpg`. Use Figma → Export → JPG
1x, or:

```powershell
curl.exe -s -H "X-Figma-Token: $env:FIGMA_TOKEN" "https://api.figma.com/v1/images/<fileKey>?ids=<nodeId>&format=jpg&scale=1"
```

That call returns a JSON object holding a temporary URL; download that URL to `qa/figma/home.jpg`.

## 2. Every page: run the QA

```powershell
node qa/run-qa.mjs --url http://localhost:8080/index.html --expect qa/figma/home.expect.json --figma-image qa/figma/home.jpg --name home
```

**Always pass `--figma-image`.** Without it only the measured check runs. A page can pass the
measured check at 92% while it shows the wrong photos (see "Known limits").

The report goes to `qa-report/home.md`, together with `home.json` and full-page screenshots for
every width. The exit code is `0` when every gate passes and `1` when a gate fails.

| Option | Use |
|---|---|
| `--expect <file>` | Repeat it for tablet / mobile frames. |
| `--widths 1920,1366,1024,768,375,320` | Change the responsive widths. |
| `--baseline <score>` | Elementor stage: the HTML build's score for the same page. The run fails if Elementor is more than 2 points below it. |
| `--min 90 --min-section 85` | Change the gates (only with the lead's OK). |
| `--no-shots` | Skip the screenshots. |

The runner settles the page before measuring:
- scrolls through it (lazy images, ScrollTrigger);
- finishes GSAP and Elementor entrance animations;
- switches transitions off;
- puts Slick and Swiper sliders on slide 1;
- waits for fonts and images.

## 3. The loop: first pass, fix, re-test, report

1. Run QA on the **first build, before any fix**. Copy `qa-report/home.json` to `qa-report/home-initial.json`; that is the first-pass accuracy.
2. Fix critical issues, then major. Log each fix in `qa-report/fixes.json`:
   `[{ "round": 1, "rule": "spacing.y", "issue": "stats labels 20px high", "fix": "gap 0 on divider", "where": "page" }]`
3. Re-run the same QA command, at most three rounds.
4. Write the loop report:

```powershell
node qa/qa-loop-report.mjs --before qa-report/home-initial.json --after qa-report/home.json --fixes qa-report/fixes.json --project <client-slug>
```

It writes `qa-report/home-loop.md`: initial accuracy, issues found by severity, fixes applied, re-test accuracy, and what is left for human QA. It also writes `qa-report/metrics.json`. Fill `hours.estimate`, `hours.actual` and `hours.manualCorrection` from Orbit. Across projects: `node qa/qa-loop-report.mjs --aggregate <metrics.json files>` gives the average first pass, the time saved and the defects that keep recurring.

### Reading the report

- **Worst differences** lists each Figma element that does not match, by section, worst first.
  Examples: `x -240px`, `height 16px (line wrap?)`, `font-size 18 vs 20`, `not found`.
- **Position shift** per section shows a section whose content starts too high or too low. That
  usually means the section above has the wrong height.
- **Responsive → severe** issues block delivery. **Warnings** (small text, tap targets under
  44px, wrapping buttons) are reviewed and fixed, or accepted with a reason in the report.

Fix the cause in the section's CSS, or in the Elementor globals and classes, then run again.
Repeat until the result is **PASS**. Keep the final report with the project.

## 4. Pages that need a login (WordPress drafts)

The headless browser is not logged in, so a draft or private page shows the login page or a 404.
Use the **console route** — one file, one paste, all widths:

```powershell
node qa/make-console-qa.mjs --out qa-report/console-qa-home.js --expect qa/figma/home.expect.json
```

Open the draft page in your logged-in browser → DevTools → Console → paste the whole file → Enter.
After about a minute it prints a table per width and `PASS` / `FAIL`; the full result is in
`window.__irQA`. It opens the page in same-origin frames (your login applies) at 1920 / 1366 /
1024 / 768 / 375 / 320 and runs the Figma match (at the frame width), responsive, menu and
semantics checks with the same gates as `run-qa.mjs`.

Not in the console route: the **visual match** (it needs a screenshot) and the real-mouse
desktop dropdown check. Run `run-qa.mjs` on a published staging URL for those before handover.

## 5. What the script cannot judge (manual, every page)

- **Mobile menu:** opens at tablet and mobile, is full width, sits above the content and closes again.
- **Interaction:** hover and focus states, sliders (swipe + keyboard), accordions, tabs and forms.
- **Animations:** they play as in the source.

## Known limits

- The **measured** check compares boxes only. A wrong photo with the right size, text hidden behind
  an image and a wrong background colour all pass it. The **visual** check catches them; read
  both, and look at the heat-map.

- **Carousels:** if the Figma frame shows a carousel mid-scroll, that section scores lower even
  when it is right. Note it in the report.
- **Wrong frame:** the score compares against the frame you give it. A frame with placeholder
  copy gives low scores for text that was changed on purpose.
- **Score width:** the score is taken at the frame's own width only. Other widths are covered by
  the responsive check, or by extra frames.
