# A2 — Setup.svelte split (#18) — deferred, not landed (2026-12-18)

Worker `a2-setup-split` completed without modifying `Setup.svelte`; it only added six unused
components under `src/components/setup/` plus `src/lib/setup-data.ts`. Main lane copied them into
the landing worktree and attempted an integration preserving the existing props, testids, vibe
warning/ceiling behavior, and tokens.

That integration was **reverted, not shipped**: after replacing the header, resume, names, vibe,
warning, and secondary-entry blocks, `svelte-check --strict` reported 122 unused-CSS selector
warnings in `Setup.svelte` (the extracted sections' old scoped styles remained). The worker's
`SetupResume.svelte` also had invalid `bind:` prop syntax, which was corrected during the attempt.
Given the C: disk-pressure window, main lane restored the original `Setup.svelte` and removed the
extracted files rather than risk a large style/behavior refactor without a clean verification pass.

No A2 files are included in release 12. A future slice should extract one section at a time and
remove the corresponding scoped styles in the same commit, then run setup/consent/rooms journeys.
