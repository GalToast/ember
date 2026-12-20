// Manifest integrity: every referenced asset must exist on disk.
// A manifest that points at missing files fails install silently in the browser, so this is checked here.
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
const exists = (src) => existsSync(`public/${src}`);

test('every icon, shortcut icon and screenshot in the manifest exists in public/', () => {
  for (const icon of manifest.icons || []) assert.ok(exists(icon.src), `icon ${icon.src}`);
  for (const sc of manifest.shortcuts || []) for (const icon of sc.icons || []) assert.ok(exists(icon.src), `shortcut icon ${icon.src}`);
  for (const shot of manifest.screenshots || []) assert.ok(exists(shot.src), `screenshot ${shot.src}`);
});

test('screenshots declare a real size, form factor and label', () => {
  assert.ok((manifest.screenshots || []).length >= 2, 'at least wide + narrow');
  for (const shot of manifest.screenshots) {
    assert.match(shot.sizes, /^\d+x\d+$/, `${shot.src} sizes`);
    assert.ok(['wide', 'narrow'].includes(shot.form_factor), `${shot.src} form_factor`);
    assert.ok(shot.label && shot.label.length > 3, `${shot.src} label`);
  }
  assert.ok(manifest.screenshots.some((s) => s.form_factor === 'wide'));
  assert.ok(manifest.screenshots.some((s) => s.form_factor === 'narrow'));
});

test('shortcuts point at a real entry url and carry an icon', () => {
  for (const sc of manifest.shortcuts || []) {
    assert.ok(sc.name && sc.url, 'name + url required');
    assert.equal(sc.url, './', 'only the app root is a real entry url; a room shortcut needs a user-supplied code');
    assert.ok((sc.icons || []).length > 0, 'shortcut icon');
  }
});
