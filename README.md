# Developer AI

Instruction docs that Claude Code follows to build websites — from a Figma design to HTML, and from
HTML to a WordPress theme (custom PHP / ACF, or Elementor). Lessons from real builds are added to
these docs as new rules, so every next build starts from them.

## Skills — one folder per skill

```
Developer AI/
├── html/        skill.md  +  HTML-Design-Skill.pdf              Figma → HTML
├── wordpress/   skill.md  +  WordPress-ACF-Skill.pdf            HTML → custom WordPress theme (PHP + ACF PRO)
├── elementor/   skill.md  +  WordPress-Elementor-Skill.pdf      HTML → WordPress + Elementor Pro
├── theme/       skill.md  +  WordPress-Theme-Based-Skill.pdf    existing WordPress theme → client site
├── MasterWP/    skill.md  +  Master-WordPress-Build-Skill.pdf   Figma → WordPress directly (any page builder)
├── QA/          skill.md  +  QA-Skill.pdf  +  qa-kit/           website QA for any HTML / WordPress site
└── time line/   build-time reports
```

Each folder has the **skill** (`skill.md`, the file Claude follows) and its **PDF** (the human guide:
purpose, project folder structure, full steps, master prompt, final checks).

| Folder | Use it for |
|---|---|
| [`html/`](html/skill.md) | **Figma → HTML.** One-time setup for an empty project folder. Builds a token-driven front-end starter (`vendor.css`, `global.html`, `CLAUDE.md`, folder structure) from the Figma file. |
| [`wordpress/`](wordpress/skill.md) | **HTML → custom WordPress theme** (PHP + ACF PRO). Page builder choice — ACF Flexible Content / Gutenberg (ACF Blocks) / Both (§108), forms plugin (§109), ACF PRO only (§110), ACF local JSON + sync (§111). |
| [`elementor/`](elementor/skill.md) | **HTML → WordPress with Elementor Pro.** Main rule (§96): the Elementor site must match the HTML site visually and functionally. |
| [`theme/`](theme/skill.md) | Finishing a site on an **existing WordPress theme** to the client's requirements. |
| [`MasterWP/`](MasterWP/skill.md) | **Figma → WordPress** with no HTML step, with any page builder. |
| [`QA/`](QA/skill.md) | **Website QA** on its own, for any HTML or WordPress site: design compare, company QA checklist, `BUGS.md`, verify loop, final round. `qa-kit/` holds the measured checks (Figma match, responsive, menu, semantics, links). |

### Built into every skill — SEO / AEO / GEO, pre-rendering & security

| Skill | Section |
|---|---|
| `html/skill.md` | generated `CLAUDE.md` rules 21–24 + §11 |
| `wordpress/skill.md` | §120 |
| `elementor/skill.md` | §152 |
| `MasterWP/skill.md` | D116 |
| `theme/skill.md` | Rules 11–13 |
| `QA/skill.md` | checklist E (SEO) + E2 (Security) |

SEO / AEO / GEO metadata (title, description, canonical, Open Graph, JSON-LD), `sitemap.xml`,
`robots.txt` (AI crawlers allowed), `llms.txt`, content pre-rendered for search engines and AI
crawlers, CSP + security headers, and zero `npm audit` vulnerabilities.

## How to use

1. Open the skill's PDF and create the project folder exactly as it shows.
2. Copy the skill's `skill.md` into the project folder it names (`HTML/skill.md`,
   `Wordpress/skill.md`, `MasterWP/skill.md` or `QA/skill.md`).
3. Fill in the PDF's master prompt and paste it into Claude Code, opened in the project root.
4. For WordPress builds, answer the questions asked at the start: page builder (§108) and forms
   plugin (§109).
5. Put the site login in `login.md` in the project folder (§110). **Never commit `login.md`.**

---

## GSD (Get Shit Done) — Installation & Setup Guide

GSD is a spec-driven development system for Claude Code: it plans a project in phases, then
discusses, plans, executes and verifies each phase.

- **Repo:** [open-gsd/gsd-core](https://github.com/open-gsd/gsd-core) — the active home of GSD.
  The old repo [gsd-build/get-shit-done](https://github.com/gsd-build/get-shit-done) is archived
  (read-only) and points to GSD Core.
- **Commands reference:** [COMMANDS.md](https://github.com/open-gsd/gsd-core/blob/next/docs/COMMANDS.md)
  (old copy: [gsd-build COMMANDS.md](https://github.com/gsd-build/get-shit-done/blob/main/docs/COMMANDS.md))
- **Install guide:** [install-on-your-runtime.md](https://github.com/open-gsd/gsd-core/blob/next/docs/how-to/install-on-your-runtime.md)

### Requirements (Mac and Windows)

- **Node.js 18+** and npm (npx comes with npm)
- **Claude Code** installed

Check Node:

```bash
node --version    # must be v18 or higher
```

### macOS

1. Install Node.js 18+ (skip if `node --version` already shows 18+):
   - Download the LTS installer from [nodejs.org](https://nodejs.org), **or**
   - with Homebrew: `brew install node`
2. Open **Terminal** and install GSD for Claude Code (all projects):

   ```bash
   npx @opengsd/gsd-core@latest --claude --global
   ```

   Only for the current project folder instead:

   ```bash
   npx @opengsd/gsd-core@latest --claude --local
   ```

3. Global install goes into Claude Code's config folder: `~/.claude/`.
4. **Restart Claude Code.**

### Windows

1. Install Node.js 18+ (skip if `node --version` already shows 18+):
   - Download the LTS installer from [nodejs.org](https://nodejs.org), **or**
   - in PowerShell: `winget install OpenJS.NodeJS.LTS`
   - Close and reopen PowerShell after installing, so `node` and `npx` are found.
2. Open **PowerShell** and install GSD for Claude Code (all projects):

   ```powershell
   npx @opengsd/gsd-core@latest --claude --global
   ```

   Only for the current project folder instead:

   ```powershell
   npx @opengsd/gsd-core@latest --claude --local
   ```

3. Global install goes into Claude Code's config folder: `%USERPROFILE%\.claude\`.
   GSD's Claude Code hooks run as PowerShell commands and work with or without Git Bash.
4. **Restart Claude Code.**

### Check that it works

1. Restart Claude Code, then type `/gsd` — the GSD commands should appear.
2. Start with:
   - `/gsd-new-project` — new project (empty folder)
   - `/gsd-onboard` — existing codebase

> **Command format:** the current GSD Core docs use the hyphen form (`/gsd-new-project`). Older
> installs (from the archived repo) show the colon form (`/gsd:new-project`). Use whichever form
> appears when you type `/gsd` in Claude Code.

### Update

Run the installer again — the same command works for a fresh install and for an update:

```bash
npx @opengsd/gsd-core@latest --claude --global
```

For update and uninstall details, see
[update-gsd.md](https://github.com/open-gsd/gsd-core/blob/next/docs/how-to/update-gsd.md).

### Troubleshooting

- **Command not found / no `/gsd` commands:** restart Claude Code; check that GSD was installed for
  Claude Code (`--claude`) and in the right place (`--global` = all projects, `--local` = this
  folder only).
- **`npx` not found:** Node.js is missing or not on PATH — reinstall Node.js 18+ and reopen the
  terminal.
- Do not copy GSD files from `agents/` or `commands/` by hand — always use the installer.

### Workflow

```text
/gsd-new-project  (or /gsd-onboard for an existing codebase)
        ↓
for each phase N:
  /gsd-discuss-phase N  →  /gsd-plan-phase N  →  /gsd-execute-phase N  →  /gsd-verify-work N  →  /gsd-ship N
        ↓
/gsd-complete-milestone
```

Not sure what's next? Run `/gsd-next` or `/gsd-progress`.

### Useful commands

| Command | What it does |
|---|---|
| `/gsd-new-project` | Start a new project with deep context gathering |
| `/gsd-onboard` | Guided onboarding for an existing codebase |
| `/gsd-spec-phase N` | Clarify what a phase delivers (SPEC.md), before discuss |
| `/gsd-discuss-phase N` | Gather phase context through questions before planning |
| `/gsd-ui-phase N` | UI design contract for frontend phases |
| `/gsd-plan-phase N` | Research, plan and verify a phase |
| `/gsd-execute-phase N` | Execute all plans in a phase |
| `/gsd-verify-work N` | User acceptance testing of the phase |
| `/gsd-ship N` | Create a PR from the finished phase |
| `/gsd-ui-review N` | Visual audit of the built frontend |
| `/gsd-complete-milestone` | Archive the milestone and prepare the next one |
| `/gsd-next` | Go to the next logical step |
| `/gsd-progress` | Show project status and what to do next |
| `/gsd-pause-work` / `/gsd-resume-work` | Save context and continue later |
| `/gsd-quick` | Small ad-hoc task with GSD guarantees |
| `/gsd-autonomous` | Run all remaining phases |
| `/gsd-debug` | Systematic debugging with saved state |
| `/gsd-undo` | Safely revert phase / plan commits |
| `/gsd-health` | Check the planning folder (`--repair` to fix) |
| `/gsd-help` | List all GSD commands |

Full list: [COMMANDS.md](https://github.com/open-gsd/gsd-core/blob/next/docs/COMMANDS.md).
