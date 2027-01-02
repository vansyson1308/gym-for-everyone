package com.gymforeveryone.web;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

/**
 * The web app (apps/web-demo, built with GFE_SHELL=android) in Capacitor's
 * WebView (R33, docs/adr/0037-android-package.md). Capacitor grants the page's
 * camera request after Android's own CAMERA permission dialog.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FilesPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // The page's screens are hash routes in the WebView's history: the
        // system Back goes to the previous screen, as in a browser, and
        // leaves the app only from the first one.
        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        WebView web = getBridge() != null ? getBridge().getWebView() : null;
                        if (web != null && web.canGoBack()) {
                            web.goBack();
                        } else {
                            setEnabled(false);
                            getOnBackPressedDispatcher().onBackPressed();
                            setEnabled(true);
                        }
                    }
                }
            );
    }
}
