/**
 * Step through the one-time "Get close." splash if it is on screen.
 *
 * Only the FIRST night shows it (App.svelte `beginAfterSplash`). Returning nights begin
 * straight into play — since 2026-11-25 the return-night splash is gone, because its own 2.2 s
 * timer set a flag nothing read, so every return night demanded a second tap after
 * "Start the night".
 *
 * Journeys that used to click `begin-late` unconditionally should call this instead: it clicks
 * whichever splash is present and returns false when there is none, so the same helper works for
 * a first night (splash) and a returning one (no splash).
 */
export async function stepThroughSplash(page) {
  for (const id of ['begin', 'begin-late']) {
    const el = page.getByTestId(id);
    if (await el.count()) {
      await el.first().click({ timeout: 2000 }).catch(() => {});
      return true;
    }
  }
  return false;
}
