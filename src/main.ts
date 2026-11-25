import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';

const app = mount(App, { target: document.getElementById('app')! });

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
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
