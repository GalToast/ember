/**
 * The one mute switch (100-bug #97) — shared by audio and haptics.
 *
 * Audio kept mute in memory while haptics re-read localStorage on every
 * buzz, so a failed persist split them: audio muted, haptics buzzing (or
 * the reverse after an import). Now both read this module. Until something
 * sets/loads the switch this session, the stored value is read live (fresh
 * installs and other-tab writes behave as before); once set or loaded, the
 * in-memory value wins for BOTH surfaces even if persisting it failed.
 * Rune-free on purpose: haptics must stay importable by plain strip-types
 * tests, and audio mirrors this into its $state for the UI.
 */

const MUTE_KEY = 'ember.muted';

/** In-memory override; null = not set/loaded yet this session. */
let override: boolean | null = null;

export function sharedMuted(): boolean {
  if (override !== null) return override;
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false; // unreadable storage reads as unmuted, same as loadMuted always did
  }
}

/** Set the switch and persist best-effort. Returns whether the write landed. */
export function setSharedMuted(m: boolean): boolean {
  override = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    return true;
  } catch {
    return false; // in-memory override still governs audio AND haptics
  }
}

/** (Re)load the switch from storage — boot, and after Privacy import/delete. */
export function loadSharedMuted(): boolean {
  try {
    override = localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    override = false;
  }
  return override;
}
