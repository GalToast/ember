# Receipt — install path (uiux-install-path, 2026-12-13)

Lane: pi-main-ember-uiux. Worktree `C:/Users/HP/repos/ember-install`,
branch `uiux-install-path`, base origin `2eb60fe`. Claimed on the
board (…7871); main tree untouched. Awaiting ef1b/support sequencing.

## What shipped

Stranger install flow was absent: PWA infra existed (manifest linked,
`sw.js` registered, apple meta tags) but **zero** `beforeinstallprompt`
handling and no install UI anywhere — a couple handed the link had no
in-app path to install, and the APK story existed only in docs.

- `src/main.ts`: captures the deferred prompt at boot into
  `window.__emberInstallPrompt` (it fires once, early) and records
  `appinstalled` on `window.__emberInstalled`.
- `src/components/Privacy.svelte`: new Install section —
  - "Add to home screen" button enabled ONLY by a genuine captured
    deferred event; one-shot (cleared after `prompt()`), hint copy
    says so honestly when greyed out.
  - Installed state replaces the button when `appinstalled` fired.
  - Manual steps (Android Chrome ⋮ → Install app; iOS Safari Share →
    Add to Home Screen; desktop address-bar icon).
  - Copy-link affordance (http(s) only).
  - APK line stays honest: sideloaded by the makers only, not in any
    store; keeper art stays in the APK (board 5864), web install plays
    the same nights offline without it. No QR image (no new dep).

Deliberately out of v1: a setup-screen first-run card (320×568 fold
budget is zero-slack; Privacy rail entry is the discoverable home),
QR rendering, and any store claim.

## Evidence

- `tests/install.journey.mjs` (new, auto-globbed) red-first:
  section absent pre-fix. Green after: 11 checks — section present,
  guide covers Add to Home Screen + honest sideload copy, button
  enabled iff a real deferred prompt was captured, synthetic-event
  enable path, prompt invoked exactly once, one-shot disable,
  appinstalled swaps in the installed hint, zero page errors.
- Focused: reporting PASS · tap-targets PASS · a11y PASS.
- **Full battery: ALL 34 JOURNEY SUITES PASS (1 skipped: adult-art
  precondition), RC 0** at HEAD `7a5d35f` (0 dirty, dist provenance
  exact, served == dist verified by chunk name).
- `check:svelte`: no new diagnostics beyond baseline.

## Sequencing notes

- Files: `src/main.ts`, `src/components/Privacy.svelte`,
  `tests/install.journey.mjs`, this receipt + STATUS line. Privacy
  overlaps the composed a11y work already landed (focus/group hunks)
  — this branch is off `2eb60fe` which contains it, so landing should
  be clean; ef1b/support sequence as usual.
- The deferred-prompt button can only ever be as real as the browser
  event: iOS Safari never fires it (guide covers the manual path),
  and Chromium fires it only after engagement criteria — the greyed
  state with instructions is the honest default, by design.
