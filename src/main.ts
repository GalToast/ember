import { mount } from 'svelte';
import './app.css';
import AppRoot from './AppRoot.svelte';
import { watchServiceWorkerUpdate, type SwRegistrationLike } from './lib/sw-update';
import { shouldShowUpdatePrompt } from './lib/sw-update-decision';

// Install path: capture the deferred install prompt at boot — the browser fires
// it once, early, and Privacy may not be mounted yet. The Install section
// consumes (and clears) it; nothing fake-enables an install button.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};
type NativePrivacy = { setSecure: (enabled: boolean) => void };
declare global {
  interface Window {
    __emberInstallPrompt?: BeforeInstallPromptEvent | null;
    __emberInstalled?: boolean;
    EmberPrivacy?: NativePrivacy;
  }
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__emberInstallPrompt = e as BeforeInstallPromptEvent;
});
// v3 #44: installed state persists (local-only) so Privacy/Setup keep showing
// the installed state after a reload — previously the in-memory flag reset.
try {
  window.__emberInstalled = window.localStorage.getItem('ember.installed') === '1';
} catch { /* storage unavailable: fall back to in-memory only */ }
window.addEventListener('appinstalled', () => {
  window.__emberInstalled = true;
  window.__emberInstallPrompt = null;
  try { window.localStorage.setItem('ember.installed', '1'); } catch { /* in-memory flag still set */ }
});

// Apply the saved Android privacy preference at cold start, before Privacy can mount.
try {
  if (window.localStorage.getItem('ember.secure') === '1') {
    window.EmberPrivacy?.setSecure(true);
  }
} catch { /* private mode or unavailable native bridge */ }

const app = mount(AppRoot, { target: document.getElementById('app')! });

// Hand the screen over from the first-paint skeleton (index.html #boot) once Svelte has mounted.
// Fade then remove: a hard remove flashes against the app's own enter animation.
requestAnimationFrame(() => {
  const boot = document.getElementById('boot');
  if (!boot) return;
  boot.classList.add('gone');
  setTimeout(() => boot.remove(), 280);
});

export default app;

// offline after first load — register whenever the browser supports it (secure contexts only, which
// includes http://localhost and the phone-served http://localhost:8080 route)
//
// Update prompt (50-shittiest 2026-12-14 Tier-1 #6): sw.js skipWaiting+claim means a
// new deploy takes over silently while this page keeps the OLD bundle. When a new
// worker activates on a page that already had a controller, offer a one-tap reload.
function showUpdatePrompt(reg: any): void {
  if (document.querySelector('[data-testid="sw-update"]')) return;
  const el = document.createElement('div');
  el.className = 'sw-update';
  el.setAttribute('data-testid', 'sw-update');
  el.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = 'A new version is ready - reload';
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.setAttribute('data-testid', 'sw-update-reload');
  reload.textContent = 'Reload';
  reload.addEventListener('click', () => {
    reg?.waiting?.postMessage ? reg.waiting.postMessage({ type: 'skipWaiting' }) : undefined;
    location.reload();
  });
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.setAttribute('data-testid', 'sw-update-dismiss');
  dismiss.setAttribute('aria-label', 'Dismiss update notice');
  dismiss.textContent = '✕';
  dismiss.addEventListener('click', () => el.remove());
  el.append(text, reload, dismiss);
  document.body.appendChild(el);
}

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      // Wrap showUpdatePrompt to pass reg via closure
      const promptWithReg = () => showUpdatePrompt(reg);
      watchServiceWorkerUpdate(reg as unknown as SwRegistrationLike, hadController, promptWithReg);
      // Check for a newer build whenever the app returns to the foreground — a couple
      // keeps the app open across a deploy window and never hard-reloads.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch(() => {});
}