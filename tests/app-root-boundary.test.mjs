// App-level error boundary regression: a blank page is the failure mode this prevents.
// The boundary already exists (AppRoot.svelte); this test keeps it from being removed silently.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const appRoot = readFileSync('src/AppRoot.svelte', 'utf8');

test('AppRoot keeps the Svelte boundary with a RecoveryScreen fallback', () => {
  assert.match(appRoot, /<svelte:boundary>/, 'boundary wraps <App />');
  assert.match(appRoot, /\{#snippet failed\(error\)\}/, 'failed snippet receives the error');
  assert.match(appRoot, /<RecoveryScreen \{error\} \/>/, 'boundary renders the recovery screen');
});

test('AppRoot keeps uncaught error and rejection listeners', () => {
  assert.match(appRoot, /addEventListener\('error'/, 'window error listener');
  assert.match(appRoot, /addEventListener\('unhandledrejection'/, 'unhandled rejection listener');
  assert.match(appRoot, /removeEventListener\('error'/, 'listener is cleaned up');
});
