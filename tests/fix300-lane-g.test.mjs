/**
 * fix300 lane G — storage/privacy/APK (#10, #41–#50).
 * Run: node --experimental-strip-types --no-warnings tests/fix300-lane-g.test.mjs
 */
import { readFileSync } from 'node:fs';
import { exportableData } from '../src/lib/privacy-ops.ts';
import { parseImportPayload, importSafetyWarnings } from '../src/lib/privacy-import.ts';
import { loopbackTransport, forgetPersistedLoopbackRoom } from '../src/lib/net/transport.ts';
import { scrubRoomFromUrl } from '../src/lib/net/deeplink.ts';
import { buildRecapLines } from '../src/lib/record/recap.ts';
import { unsubscribePush, reconcilePush, withPushTimeout } from '../src/lib/push.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
};
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// #10 APK permissions: vibrate + camera declared, camera hardware optional.
const manifest = read('../android/app/src/main/AndroidManifest.xml');
ok('#10 VIBRATE permission declared', manifest.includes('android.permission.VIBRATE'));
ok('#10 CAMERA permission declared', manifest.includes('android.permission.CAMERA'));
ok('#10 camera feature not required (camera-less devices install)',
  /<uses-feature[^>]*android\.hardware\.camera"[^>]*android:required="false"/.test(manifest));

// #41 forget erases the loopback log, not just the list entry.
{
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  const t = loopbackTransport({ persistKey: 'ember.loopback.rooms.v1' });
  const code = await t.create('signal', 'phone-a');
  await t.join(code, 'b', 'phone-b');
  ok('#41 room persisted before forget', (store.get('ember.loopback.rooms.v1') ?? '').includes(code));
  await t.forget(code);
  ok('#41 forget removes room from memory', t.get(code) === undefined);
  ok('#41 forget rewrites persisted blob without the room',
    !(store.get('ember.loopback.rooms.v1') ?? '').includes(code), store.get('ember.loopback.rooms.v1'));
  let pullThrew = false;
  try { await t.pull(code, 'a', 0); } catch { pullThrew = true; }
  ok('#41 forgotten room cannot be pulled', pullThrew);
  // Stale-blob scrub (no live transport / HTTP mode).
  store.set('ember.loopback.rooms.v1', JSON.stringify([{ code: 'WXYZ', log: [{ secret: 1 }] }, { code: 'ABCD', log: [] }]));
  const ls = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  ok('#41 persisted scrub removes only the named room',
    forgetPersistedLoopbackRoom('ember.loopback.rooms.v1', 'WXYZ', ls)
    && store.get('ember.loopback.rooms.v1') === JSON.stringify([{ code: 'ABCD', log: [] }]));
  ok('#41 persisted scrub is a no-op for an absent room',
    !forgetPersistedLoopbackRoom('ember.loopback.rooms.v1', 'ZZZZ', ls));
  const session = read('../src/lib/net/session.ts');
  ok('#41 forgetRoomEverywhere erases tower log + token jar',
    session.includes('ember.towerasync.') && session.includes('seatTokens.delete'));
  delete globalThis.localStorage;
}

// #42/#46 push: delete-all unsubscribes; reconcile re-registers a rotated sub.
{
  const calls = [];
  let unsubscribed = false;
  const sub = {
    endpoint: 'https://push.example/rotated',
    toJSON: () => ({ endpoint: 'https://push.example/rotated', keys: { p256dh: 'x', auth: 'y' } }),
    unsubscribe: async () => { unsubscribed = true; return true; },
  };
  const ready = Promise.resolve({ pushManager: { getSubscription: async () => sub } });
  const fetchImpl = async (url, init) => { calls.push([url, JSON.parse(init.body)]); return { ok: true }; };
  const rooms = [{ code: 'ABCD', seat: 'a', token: 'tok' }, { code: 'WXYZ', seat: 'b' }];
  const deps = { ready, roomsBase: 'https://rooms.example', senderId: 'phone-a', fetchImpl };

  const rec = await reconcilePush(deps, rooms);
  ok('#46 reconcile registers current sub for tokened rooms only',
    rec.registered === 1 && calls.length === 1 && calls[0][0].endsWith('/room/ABCD/subscribe')
    && calls[0][1].subscription.endpoint === 'https://push.example/rotated', JSON.stringify(calls));

  calls.length = 0;
  const off = await unsubscribePush(deps, rooms);
  ok('#42 unsubscribe tells store then unsubscribes locally',
    off && unsubscribed && calls.length === 1 && calls[0][0].endsWith('/room/ABCD/unsubscribe')
    && calls[0][1].endpoint === 'https://push.example/rotated', JSON.stringify(calls));

  // A hung serviceWorker.ready must not hang delete-all / register.
  let timedOut = false;
  try { await withPushTimeout(new Promise(() => {}), 20, 'service worker ready'); }
  catch (e) { timedOut = e.name === 'TimeoutError'; }
  ok('#46 ready deadline rejects instead of hanging', timedOut);
  ok('#42 unsubscribe with hung ready resolves false, never hangs',
    (await unsubscribePush({ ...deps, ready: new Promise(() => {}), timeoutMs: 20 }, rooms)) === false);

  const sw = read('../public/sw.js');
  ok('#46 SW handles pushsubscriptionchange + notifies clients',
    sw.includes("addEventListener('pushsubscriptionchange'") && sw.includes('ember:pushsubscriptionchange'));
  const roomsSrc = read('../src/components/Rooms.svelte');
  ok('#46 Rooms reconciles on mount and on rotation notice',
    roomsSrc.includes('reconcilePush') && roomsSrc.includes('ember:pushsubscriptionchange'));
  const privacy = read('../src/components/Privacy.svelte');
  ok('#42 Privacy delete-all unsubscribes push', privacy.includes('unsubscribePush'));
  // #47 Back disabled while busy.
  ok('#47 Privacy Back disabled + guarded while busy',
    /data-testid="privacy-close"/.test(privacy) && privacy.includes('disabled={!!busy} data-testid="privacy-close"')
    && privacy.includes('if (!busy) onClose()'));
}

// #43 camera pending leak: generation guard in Shoot.
{
  const shoot = read('../src/components/Shoot.svelte');
  ok('#43 late getUserMedia stream is stopped when superseded/destroyed',
    shoot.includes('cameraGen') && shoot.includes('gen !== cameraGen')
    && shoot.includes('s.getTracks().forEach((t) => t.stop())'));
  ok('#43 stopCamera invalidates pending request', /function stopCamera\(\) \{\s*cameraGen\+\+/.test(shoot));
}

// #44 recovery export importable + #49 age never exported.
{
  const exported = exportableData({
    'ember.v1': '{"names":{"a":"A","b":"B"}}',
    'ember.age.v1': '{"confirmed":true,"at":"2026-12-30T00:00:00.000Z"}',
    'ember.data-epoch': 'xyz',
    'ember.diag.probe': '1',
    'ember.focusCustom': '1',
  });
  ok('#49 age timestamp is not exported', !('ember.age.v1' in exported));
  ok('#44 export drops transient keys', !('ember.data-epoch' in exported)
    && !('ember.diag.probe' in exported) && !('ember.focusCustom' in exported));
  // An OLD raw recovery dump (with transient keys + age) now imports.
  const oldRecovery = JSON.stringify({
    app: 'ember', version: 1, exportedAt: 'x',
    data: {
      'ember.muted': '1',
      'ember.age.v1': '{"confirmed":true,"at":"2026-12-30T00:00:00.000Z"}',
      'ember.data-epoch': 'xyz', 'ember.diag.probe': '1', 'ember.focusCustom': '1',
    },
  });
  const parsed = parseImportPayload(oldRecovery);
  ok('#44 old recovery dump imports, transient/age keys dropped',
    parsed.ok && parsed.incoming['ember.muted'] === '1'
    && !('ember.age.v1' in parsed.incoming) && !('ember.data-epoch' in parsed.incoming),
    JSON.stringify(parsed));
  const recovery = read('../src/components/RecoveryScreen.svelte');
  ok('#44 recovery screen exports through exportableData', recovery.includes('exportableData(raw)'));
}

// #45 share PNG lines carry counts/dates only — no kept titles or notes.
{
  const stats = { nightsStarted: 3, returningSessions: 2, lastCardReached: 12 };
  const book = [
    // Local midnight keeps day() stable in every timezone (was Date.UTC — failed off UTC)
    { at: new Date(2026, 0, 2).getTime(), kind: 'night', title: 'SECRET TITLE', counts: {}, note: '2026-01-02T00:00:00.000Z: SECRET NOTE' },
  ];
  const lines = buildRecapLines(stats, book);
  const blob = JSON.stringify(lines);
  ok('#45 recap lines contain no kept title/note',
    !blob.includes('SECRET TITLE') && !blob.includes('SECRET NOTE') && lines.kept.length === 0, blob);
  ok('#45 recap still carries counts + dates',
    lines.stats.some((s) => s.includes('1 things kept')) && lines.footer.includes('2026-01-02'), blob);
}

// #48 import diff safety flags + duplicate JSON keys.
{
  const warnings = importSafetyWarnings(
    { 'ember.secure': '1', 'ember.muted': '1' },
    { 'ember.secure': '0', 'ember.muted': '0' },
  );
  ok('#48 secure 1→0 and muted 1→0 are named', warnings.length === 2
    && warnings[0].includes('screenshot blocking'), JSON.stringify(warnings));
  ok('#48 strengthening flags warn about nothing',
    importSafetyWarnings({ 'ember.secure': '0' }, { 'ember.secure': '1' }).length === 0);
  const dup = parseImportPayload('{"version":1,"data":{"ember.secure":"1","ember.secure":"0","ember.muted":"1"}}');
  ok('#48 duplicate keys rejected (last-wins cannot hide secure 0)',
    !dup.ok && /repeats the key ember\.secure/.test(dup.reason), JSON.stringify(dup));
  const dupTop = parseImportPayload('{"version":1,"version":1,"data":{"ember.muted":"1"}}');
  ok('#48 duplicate top-level keys rejected', !dupTop.ok, JSON.stringify(dupTop));
  const clean = parseImportPayload('{"version":1,"data":{"ember.secure":"1","ember.v1":"{\\"secure\\":\\"1\\",\\"secure\\":\\"0\\"}"}}');
  ok('#48 duplicates inside a string value are not structural', clean.ok, JSON.stringify(clean));
  const privacy = read('../src/components/Privacy.svelte');
  ok('#48 Privacy diff renders safety warnings', privacy.includes('privacy-import-warning'));
}

// #50 room code scrubbed from URL, other params/hash preserved.
{
  ok('#50 room param removed', scrubRoomFromUrl('https://x.test/ember/?room=ABCD') === 'https://x.test/ember/');
  ok('#50 other params + hash preserved',
    scrubRoomFromUrl('https://x.test/ember/?nodemo=1&room=ABCD#frag') === 'https://x.test/ember/?nodemo=1#frag');
  ok('#50 no room param -> null (no replaceState churn)', scrubRoomFromUrl('https://x.test/ember/?nodemo=1') === null);
  ok('#50 invalid href -> null', scrubRoomFromUrl('not a url') === null);
  const app = read('../src/App.svelte');
  ok('#50 App scrubs via replaceState after reading bootRoom',
    app.includes('scrubRoomFromUrl(location.href)') && app.includes('history.replaceState'));
}

console.log(`\nfix300-lane-g: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
