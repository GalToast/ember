package com.fredcouples.ember;

import android.util.Log;
import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import androidx.activity.OnBackPressedCallback;

public class MainActivity extends BridgeActivity {
  // Instance state, reset in onCreate (#92): these were static and never
  // reset, so after Activity recreation (rotation, process restore, WebView
  // reload) a stale backReady=true trapped hardware Back — handleBack
  // dispatched into a page whose handler had not registered yet and
  // swallowed the press. The SPA re-registers via setReady(true) on mount.
  private volatile boolean nightLive = false;
  private volatile boolean backReady = false;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    // Fresh page, fresh registration: Back falls through to the platform
    // default until the SPA calls setReady(true) again.
    nightLive = false;
    backReady = false;
    // FLAG_SECURE defaults ON natively, before any WebView content exists.
    // The JS preference (localStorage ember.secure) can only be read after
    // the page loads, so applying it from JS alone left a window where a
    // screenshot/recents thumbnail could capture the first frames even with
    // screenshot blocking enabled. main.ts now always calls setSecure(pref)
    // at boot, clearing this only when the user turned blocking off.
    getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
    super.onCreate(savedInstanceState);
    registerBackDispatcher();
    getBridge().getWebView().addJavascriptInterface(new Object() {
      @JavascriptInterface
      public void setSecure(final boolean enabled) {
        runOnUiThread(() -> {
          if (enabled) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
          } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
          }
        });
      }
    }, "EmberPrivacy");
    // Task #480 (device walk): hardware BACK while a night is live must pause the night IN-APP,
    // not background the app. The SPA reports night-liveness through this interface; onBackPressed
    // dispatches 'ember:hardware-back' instead of exiting while a night is live.
    getBridge().getWebView().addJavascriptInterface(new Object() {
      @JavascriptInterface
      public void setNightLive(final boolean live) {
        Log.d("EmberBack", "setNightLive -> " + live);
        nightLive = live;
      }
      @JavascriptInterface
      public void setReady(final boolean ready) {
        Log.d("EmberBack", "setReady -> " + ready);
        backReady = ready;
      }
    }, "EmberBack");
  }

  @Override
  public void onDestroy() {
    backReady = false;
    nightLive = false;
    super.onDestroy();
  }

  private boolean handleBack() {
    Log.d("EmberBack", "handleBack fired; nightLive=" + nightLive + " backReady=" + backReady);
    // Back is routed in-app on EVERY screen (setup/browse/games/closer/...),
    // not only while a night is live: the SPA decides step-back vs exit.
    // Before the SPA registers its handler, fall through to the platform
    // default so Back is never dead on a failed/slow WebView load.
    if (backReady && getBridge() != null && getBridge().getWebView() != null) {
      getBridge().getWebView().evaluateJavascript(
          "window.dispatchEvent(new CustomEvent('ember:hardware-back'))", null);
      return true;
    }
    return false;
  }

  // #480 hardening (2027-01-02): the dispatcher callback used to setEnabled(false)
  // permanently after one fallback exit, so EVERY later Back — including mid-night —
  // exited for the rest of the process lifetime even after the SPA registered
  // setReady(true). Re-enable on every WebView page load so a late SPA registration
  // is honoured and the in-app guard survives the first early press.

  // S23 / Android 13 device walk (#480): hardware BACK can reach dispatchKeyEvent
  // without ever calling onBackPressed(). Intercept KEYCODE_BACK here as well so
  // the in-app pause guard actually fires instead of exiting to the launcher.
  @Override
  public boolean dispatchKeyEvent(KeyEvent event) {
    if (event.getKeyCode() == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
      if (handleBack()) return true;
    }
    return super.dispatchKeyEvent(event);
  }

  @Override
  public void onBackPressed() {
    Log.d("EmberBack", "onBackPressed fired; nightLive=" + nightLive);
    if (handleBack()) return;
    super.onBackPressed();
  }

  // Capacitor 8 / Android 13+ predictive back routes through OnBackPressedDispatcher,
  // bypassing both onBackPressed() and dispatchKeyEvent(). Register a higher-priority
  // callback so the #480 in-app pause guard actually fires on the S23.
  private OnBackPressedCallback backCallback;

  private void registerBackDispatcher() {
    backCallback = new OnBackPressedCallback(true) {
      @Override public void handleOnBackPressed() {
        Log.d("EmberBack", "dispatcher callback fired; nightLive=" + nightLive);
        if (handleBack()) return;
        setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
      }
    };
    getOnBackPressedDispatcher().addCallback(this, backCallback);
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) {
      // #480 hardening: re-arm the back callback whenever the WebView regains focus.
      // A fallback exit disabled it; without this re-enable the guard stayed dead for
      // the process lifetime and every later Back exited the app mid-night.
      if (backCallback != null && !backCallback.isEnabled()) {
        Log.d("EmberBack", "re-enabling back dispatcher callback");
        backCallback.setEnabled(true);
      }
      getWindow().getDecorView().setSystemUiVisibility(
          View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
              | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
              | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
              | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
              | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
              | View.SYSTEM_UI_FLAG_FULLSCREEN);
    }
  }
}
