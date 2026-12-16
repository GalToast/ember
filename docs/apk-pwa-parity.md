# APK vs PWA parity checklist (support #8, 2026-12-16)

Container differences that can silently diverge between the installed PWA
and the Capacitor APK. Verify on a real device per container; receipt each
row (device + date + pass/fail). Devices: S21 spare (networked),
OnePlus 7T Pro HD1907 `77aeb8a8` (networked since 2026-12-16, WiFi restored
via conmon-disable; eng kernel + Magisk root).

## Checklist

| # | Surface | PWA expectation | APK expectation | Verify |
|---|---------|-----------------|-----------------|--------|
| 1 | System font scale 1.3 (support #11) | Layout holds at 1.3 (journey pins cover 360px) | WebView `textZoom` may compound with system scale — double-scaling risk | Set system font size largest on device; open Setup + Rooms; screenshot receipt |
| 2 | Service worker update | New deploy activates on relaunch; stale chunk never sticks | No SW (or SW scoped differently) — assets come from the APK bundle; updates require APK reinstall | Note the behavior per container; pin which update path each build uses |
| 3 | Share sheets | `navigator.share` may be absent in Chrome custom tabs | Share intent chooser differs; fallback copy-to-clipboard path must fire | Tap share on a recap in both containers |
| 4 | Push subscribe | SW.ready reachable; subscribe timeout guard surfaces errors (support #2) | WebView SW support varies by builder config | Toggle push in both containers; error must be visible, never hang |
| 5 | Safe-area insets | `env(safe-area-inset-*)` honored by browser chrome | WebView may report 0 insets — notch overlap risk | Screenshot header/dock on notched device per container |
| 6 | Keyboard viewport | VisualViewport resize on focus (mobile input zoom) | WebView resize behavior differs (`adjustResize` vs overlay) | Focus search input; dock must not cover the input |
| 7 | Back button | Browser back = history; deep-link splash rules apply | Android back = WebView history or exit | Back from room/deck screens per container |
| 8 | Storage persistence | localStorage survives; eviction under quota (#3 doctrine) | WebView storage may clear on app data clear/update | Kill + relaunch; seen/book state intact |
| 9 | Deep links (`?record=N`, `?anchor=N`) | isDeepLink splash bypass | Same URL handling inside WebView | Open deep link in both containers |

## Receipts

- 2026-12-16: checklist authored (support lane). Device rows above are
  UNVERIFIED until a tap-through receipt lands per row.
- Transfer note (measured same day): `adb push` sync silently drops files
  on the OnePlus eng-kernel device; device `curl` pull over LAN works.
  Relevant when moving test APKs/corpus to that device.
