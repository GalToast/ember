/**
 * Per-device 18+ confirmation.
 *
 * This is deliberately separate from the mutual adult-consent chip in Setup:
 * age is a fact about the person holding the phone, consent is a decision the
 * couple makes together for a night. The flag never leaves the device, like
 * everything else Ember stores.
 */
const KEY = 'ember.age.v1';

export function ageConfirmed(): boolean {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw)?.confirmed === true : false;
  } catch {
    return false;
  }
}

export function setAgeConfirmed(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ confirmed: true, at: new Date().toISOString() }));
  } catch {
    /* private mode / storage disabled: fail closed on the next boot */
  }
}

export function clearAge(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
