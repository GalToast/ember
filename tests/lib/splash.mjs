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
  const gate = page.getByTestId('age-gate');
  // Wait for the gate OR the app content. Waiting only for the gate would burn
  // the full timeout on every journey that legitimately has no gate.
  await page.waitForFunction(
    () => document.querySelector('[data-testid="age-gate"]') ||
      document.querySelector('[data-testid="begin"], [data-testid="modes"], [data-testid="games-hub"], [data-testid="stage"], [data-testid="splash-sample"]'),
    null,
    { timeout: 8000 },
  ).catch(() => {});
  if (await gate.count()) {
    await page.getByTestId('age-gate-confirm').click({ timeout: 2000 }).catch(() => {});
  }
}

export async function stepThroughSplash(page) {
  // 18+ gate (2026-12-19): a fresh profile boots to the gate before splash/setup.
  await passAgeGate(page);
  // 'begin-late' belonged to the deleted SplashLate; only 'begin' renders now.
  const el = page.getByTestId('begin').first();
  const appeared = await el.waitFor({ state: 'visible', timeout: 1500 }).then(() => true).catch(() => false);
  if (!appeared) return false;
  await el.click({ timeout: 2000 }).catch(() => {});
  return true;
}
