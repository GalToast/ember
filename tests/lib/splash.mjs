/**
 * Step through the one-time "Get close." splash if it is on screen.
 *
 * Splash-first boot (2026-12-11): a first night (no completed night in persisted
 * storage) boots straight to the splash BEFORE setup; returning nights boot to
 * setup directly. This helper is therefore called right after goto/reload in
 * journeys: it waits briefly for the splash to appear (a reload can outrun the
 * first render — checking instantly races the mount and misses the splash),
 * clicks whichever splash CTA is present (`begin`, legacy `begin-late`), and
 * returns false when there is none, so the same call is a safe no-op on
 * returning nights and on the play screen.
 */
/** Confirm the 18+ gate when it is on screen (fresh profile). Safe no-op otherwise. */
export async function passAgeGate(page) {
  // The gate is a LAZY chunk since 2026-12-22, so under CI load it can appear
  // after a fixed wait. Retry until the gate is genuinely gone (or app content
  // shows), instead of clicking once and hoping.
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const gate = page.getByTestId('age-gate');
    if (await gate.count()) {
      await page.getByTestId('age-gate-confirm').click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(250);
      if (!(await gate.count())) return;
    } else {
      const content = await page.evaluate(() => !!document.querySelector(
        '[data-testid="begin"], [data-testid="modes"], [data-testid="games-hub"], [data-testid="stage"], [data-testid="splash-sample"], [data-testid="start"], [data-testid="privacy-open"]',
      )).catch(() => false);
      if (content) return;
    }
    await page.waitForTimeout(300);
  }
}

export async function stepThroughSplash(page) {
  // 18+ gate (2026-12-19): a fresh profile boots to the gate before splash/setup.
  await passAgeGate(page);
  // 'begin-late' belonged to the deleted SplashLate; only 'begin' renders now.
  const el = page.getByTestId('begin').first();
  // Bugfix: a seeded/returning night can already be past the splash when this helper runs.
  // Waiting a fixed 20s for `begin` in that state guarantees a spurious timeout warning
  // and burns 20s of the journey's budget under CI load. If post-splash content is
  // already present and no begin CTA exists, return false immediately (documented no-op).
  const alreadyPast = await page.evaluate(() => !document.querySelector('[data-testid="begin"]') && !!document.querySelector(
    '[data-testid="modes"], [data-testid="games-hub"], [data-testid="stage"], [data-testid="start"], [data-testid="privacy-open"]',
  )).catch(() => false);
  if (alreadyPast) return false;
  // 4s was too short when the full suite saturates the box: the journey then waited forever
  // for a screen the still-mounted splash was hiding. Give it the same budget as the
  // individual waits, and say so loudly instead of returning false into silence.
  const appeared = await el.waitFor({ state: 'visible', timeout: 20000 }).then(() => true).catch(() => false);
  if (!appeared) { console.warn('stepThroughSplash: the begin CTA never appeared within 20s'); return false; }
  await el.click({ timeout: 5000 }).catch(() => {});
  return true;
}
