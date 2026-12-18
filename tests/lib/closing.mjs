/**
 * Finish the night from the warm landing through the D5 closing ritual to Celebration.
 *
 * D5 (2026-12-18): END on a live night shows the warm landing; its `finish` button sends a
 * second END that opens the anchor closing ritual (lazy-loaded Closer), not Celebration
 * directly. The ritual's intro has `closer-skip-intro` ("Skip this one"), which moves the
 * closing ritual to its close stage; its primary button `closer-back` (labelled "Finish the
 * night") dispatches CLOSER_CLOSE and lands on Celebration. This helper walks that flow with
 * condition waits (no fixed sleeps) and tolerates both the landing-present path and the
 * landing-absent path (END straight to the closing ritual).
 *
 * Returns the visible Celebration locator; throws if the flow times out.
 */
export async function finishToCelebration(page, { timeout = 15000 } = {}) {
  // 1. Warm landing, closing ritual, or Celebration is on screen.
  await page.waitForFunction(
    () => !!document.querySelector(
      '[data-testid="finish"], [data-testid="closer-skip-intro"], [data-testid="closer-screen"], [data-testid="celebration"]',
    ),
    null,
    { timeout, polling: 50 },
  );

  // 2. Finish the warm landing (second END) when it is present.
  const finish = page.getByTestId('finish');
  if (await finish.count()) {
    await finish.first().click({ timeout });
  }

  // 3. The anchor closing ritual (D5) sits between the landing and Celebration. Its
  //    chunk is lazy-loaded, so wait for either the intro's skip button or Celebration.
  await page.waitForFunction(
    () => !!document.querySelector('[data-testid="closer-skip-intro"], [data-testid="celebration"]'),
    null,
    { timeout, polling: 50 },
  );
  const skip = page.getByTestId('closer-skip-intro');
  if (await skip.count()) {
    await skip.first().click({ timeout });
    // CLOSER_SKIP moves the closing ritual to its warm close stage; its primary
    // button ("Finish the night") is the one that logs the night and celebrates.
    const back = page.getByTestId('closer-back');
    await back.waitFor({ state: 'visible', timeout });
    await back.click({ timeout });
  }

  // 4. Celebration is the logged-night screen; its lazy chunk may still be warming up.
  const celebration = page.getByTestId('celebration');
  await celebration.waitFor({ state: 'visible', timeout });
  return celebration;
}
