import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fredcouples.ember',
  appName: 'Ember',
  webDir: 'dist',
  // Rooms store reachability (UX50 #26, device #8530): with the default
  // androidScheme 'https', LAN http:// fetches are mixed-content blocked
  // even when usesCleartextTraffic is set (verified on spares: flags present,
  // fetch still failed; browser PWA on same phone worked). androidScheme
  // 'http' makes the app origin http://localhost (a secure context, so SW
  // still works), cleartext permits the LAN store, and the https Tailscale
  // funnel works from an http origin (mixed content only blocks https->http).
  server: {
    androidScheme: 'http',
    cleartext: true,
  },
};

export default config;
