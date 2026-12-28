/**
 * Dock B2 test helper — the bridge between the OLD seven flat setup testids and the
 * new five-destination dock (IA ruling 2026-12-25: 5 iconed destinations in ONE row,
 * zero clip at 320x568; sub-items moved into accessible sub-panels anchored above
 * the dock row, keeping their ORIGINAL testids and handlers).
 *
 *   old rail (7 flat entries):        new dock (5 doors, sub-items in panels):
 *   games-open  Play a game      ->   dock-play     panel  [games-open]
 *   browse-open Browse decks    ->   dock-browse   panel  [browse-open]
 *   seeds-open  Wishes (badge)  ->   dock-wishes   panel  [seeds-open]
 *   custom-open Write a card    ->   dock-new      panel  [custom-open, ptp-open, record-open]
 *   ptp-open    Pass the phone  ->   dock-new      panel  [custom-open, ptp-open, record-open]
 *   record-open The record      ->   dock-new      panel  [custom-open, ptp-open, record-open]
 *   privacy-open Privacy & data ->   dock-settings panel  [privacy-open]
 *
 * dockOpen(page, id) returns page.getByTestId(id) — the SAME locator shape the old
 * call sites used — so every chained .click()/.count()/.waitFor() is preserved.
 * If the target is already visible it is a NO-OP (e.g. games-open on the play
 * screen, where it still lives at src/App.svelte:828). Otherwise the containing
 * dock destination is clicked open first, so the sub-item is reachable when the
 * caller's chained action runs.
 */

// sub-item testid -> the dock destination that owns its panel
const DOCK_HUBS = {
  'games-open': 'dock-play',
  'browse-open': 'dock-browse',
  'seeds-open': 'dock-wishes',
  'custom-open': 'dock-new',
  'ptp-open': 'dock-new',
  'record-open': 'dock-new',
  'privacy-open': 'dock-settings',
};

const DIRECT_DOORS = { 'games-open': 'dock-play', 'browse-open': 'dock-browse', 'seeds-open': 'dock-wishes', 'privacy-open': 'dock-settings' };
export const dockOpen = async (page, id) => {
  // One-tap doors (playtest P1-7): the door itself navigates, panel button is legacy.
  if (DIRECT_DOORS[id] && await page.getByTestId(DIRECT_DOORS[id]).first().isVisible().catch(() => false)) {
    return page.getByTestId(DIRECT_DOORS[id]);
  }
  const target = page.getByTestId(id);
  const hub = DOCK_HUBS[id];
  if (hub) {
    const door = page.getByTestId(hub);
    // Visible target (other screen, panel already open) -> NO-OP, as per contract.
    if (!(await target.first().isVisible().catch(() => false))
      && (await door.first().isVisible().catch(() => false))) {
      await door.first().click().catch(() => {});
      await target.first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    }
  }
  return target;
};

export default dockOpen;
