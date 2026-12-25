package com.fredcouples.ember;

import android.util.Log;
import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

public class MainActivity extends BridgeActivity {
  private static volatile boolean nightLive = false;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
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
    }, "EmberBack");
  }

  @Override
  public void onBackPressed() {
    Log.d("EmberBack", "onBackPressed fired; nightLive=" + nightLive);
    if (nightLive) {
      getBridge().getWebView().evaluateJavascript(
          "window.dispatchEvent(new CustomEvent('ember:hardware-back'))", null);
      return;
    }
    super.onBackPressed();
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) {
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
