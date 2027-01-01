/** Economy coach dismissal flag (localStorage, private-mode safe) — extracted from App.svelte (#17 slice 2). */
import { noteStorageWrite } from './storage-health';
const ECONOMY_COACH_KEY = 'ember.coach.economy.v1';

export function readEconomyCoachSeen(): boolean {
  try { return localStorage.getItem(ECONOMY_COACH_KEY) === '1'; } catch { return false; }
}

export function markEconomyCoachDismissed(): void {
  try { localStorage.setItem(ECONOMY_COACH_KEY, '1'); noteStorageWrite(true, ECONOMY_COACH_KEY); } catch { noteStorageWrite(false, ECONOMY_COACH_KEY); }
}
