/** Select the adult-content consent checkbox when the current deck set requires it. */
export async function acceptAdultConsent(page) {
  const consent = page.getByTestId('adult-consent');
  if (await consent.count()) await consent.check();
}
