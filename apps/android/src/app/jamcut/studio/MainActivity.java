package app.jamcut.studio;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.util.ArrayList;
import java.util.List;

/**
 * JamCut Studio for Android and Googlebooks. Everything runs on the device: {@link Engine}
 * starts the editor's engine (Node.js, FFmpeg) and this activity shows its page in a WebView. A
 * second WebView, kept behind the first, runs the compositor the engine draws previews and exports
 * with (the job a hidden Electron window does on desktops).
 */
public class MainActivity extends Activity implements Engine.Listener {
    private static final String TAG = Engine.TAG;
    private static final int PICK_FILES = 1;
    private static final int ASK_MICROPHONE = 2;
    private static final int BG = SplashScreen.BG;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView web;
    private WebView renderer;
    private NativeBridge bridge;
    private SplashScreen splash;
    private ValueCallback<Uri[]> chooser;
    private PermissionRequest microphoneRequest;
    private Engine engine;
    private int port;
    private String token;
    private boolean editorShown;
    private int probes;
    /** Files shared to the app before the editor was up. */
    private final List<Uri> pendingShares = new ArrayList<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);
        root = new FrameLayout(this);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(BG);
        createWebViews();
        splash = new SplashScreen(this, this::restart);
        root.addView(splash.view(), match());
        setContentView(root);

        collectShares(getIntent());
        engine = Engine.get(this);
        EngineService.start(this);
        engine.start(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        collectShares(intent);
        if (editorShown) importShares();
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        engine.setListener(null);
        destroyWebViews();
        if (isFinishing()) {
            engine.stop();
            EngineService.stop(this);
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        // Route Back into the single-page editor so dialogs, nested compound clips, and panels
        // dismiss naturally instead of killing or unloading the WebView.
        if (!editorShown || web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("window.dispatchEvent(new Event('jamcut-back'));", null);
    }

    // ---- The engine ------------------------------------------------------------------------------

    @Override
    public void onStatus(String text) {
        if (!editorShown) splash.setStatus(text);
    }

    @Override
    public void onReady(int p, String t) {
        port = p;
        token = t;
        splash.setStatus("Opening the editor…");
        probes = 0;
        web.loadUrl(base() + "?token=" + t);
    }

    @Override
    public void onFailed(String message) {
        Log.w(TAG, "engine failed: " + message);
        editorShown = false;
        showError(message);
    }

    private String base() {
        return "http://127.0.0.1:" + port + "/";
    }

    private boolean isEditor(Uri uri) {
        return uri != null && "http".equals(uri.getScheme()) && "127.0.0.1".equals(uri.getHost()) && uri.getPort() == port;
    }

    // ---- The WebViews ------------------------------------------------------------------------------

    private void createWebViews() {
        renderer = new WebView(this);
        configure(renderer);
        renderer.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isEditor(request.getUrl());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) handler.postDelayed(MainActivity.this::loadRenderer, 2000);
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                return recoverFromCrash();
            }
        });
        // Behind the editor and never seen, but attached and "visible", so Android does not throttle it.
        root.addView(renderer, 0, match());

        web = new WebView(this);
        configure(web);
        web.setWebViewClient(new EditorClient());
        web.setWebChromeClient(new EditorChrome());
        web.setDownloadListener((url, userAgent, disposition, mime, length) -> saveExport(Uri.parse(url), mime));
        web.setVisibility(View.INVISIBLE);
        root.addView(web, 1, match());
        bridge = new NativeBridge(web)
                .on("share", (params, request) -> SharedFiles.share(this, params.getString("path"), request))
                .on("save", (params, request) -> SharedFiles.saveExport(this, engine.workspace(), params.getString("path"), null, request))
                .on("checkOrigins", (params, request) -> NativeBridge.checkOrigins(this, base(), request));
        releaseFontProvider();
    }

    /** Seconds after the WebViews start, or a page loads, at which to let go of the font provider. */
    private static final int[] RELEASE_AFTER = {1, 2, 4, 7, 11, 16, 30, 60};
    private final Runnable collect = () -> new Thread(() -> Runtime.getRuntime().gc(), "jamcut-gc").start();

    /**
     * Keeps a Google Play services restart (it updates itself at any time) from closing the editor.
     * When WebView starts it opens fonts from Play services, and the connection stays until the
     * garbage collector finds it. Until then Android kills this app, and a running export, along with
     * Play services ("depends on provider ... FontsProvider in dying proc"). WebView has no setting to
     * turn that off and this app allocates too little Java memory for a timely collection, so ask for
     * a few. Each takes about 25 ms, off the main thread.
     */
    private void releaseFontProvider() {
        handler.removeCallbacks(collect);
        for (int seconds : RELEASE_AFTER) handler.postDelayed(collect, seconds * 1000L);
    }

    private void destroyWebViews() {
        if (bridge != null) bridge.disconnect();
        for (WebView v : new WebView[] {web, renderer}) {
            if (v == null) continue;
            root.removeView(v);
            v.destroy();
        }
        web = null;
        renderer = null;
    }

    private void configure(WebView v) {
        v.setBackgroundColor(BG);
        WebSettings s = v.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setBuiltInZoomControls(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        CookieManager.getInstance().setAcceptCookie(true);
    }

    private void loadRenderer() {
        if (renderer != null && port > 0) renderer.loadUrl(base() + "render-host.html");
    }

    /** All WebViews share one renderer process: if it dies, start both pages again. */
    private boolean recoverFromCrash() {
        Log.w(TAG, "WebView renderer is gone; reloading the editor");
        destroyWebViews();
        createWebViews();
        editorShown = false;
        splash.view().setVisibility(View.VISIBLE);
        splash.view().setAlpha(1f);
        if (engine.isReady()) onReady(engine.port(), engine.token());
        return true;
    }

    private final class EditorClient extends WebViewClient {
        private boolean failed;

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (isEditor(request.getUrl())) return false;
            // Links out of the editor open in the browser.
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
            } catch (ActivityNotFoundException e) {
                /* nothing to open it with */
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            failed = false;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            failed = true;
            Log.i(TAG, "editor page failed: " + error.getDescription());
            // The engine may still be binding its port: try again shortly.
            handler.postDelayed(() -> {
                if (engine.isReady()) web.loadUrl(base());
            }, 1000);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            CookieManager.getInstance().flush();
            if (failed || !isEditor(Uri.parse(url))) return;
            // Signed in (the cookie is set): now the compositor page can connect too.
            loadRenderer();
            bridge.connect(base());
            showEditor();
            probe();
            releaseFontProvider();
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            return recoverFromCrash();
        }
    }

    private final class EditorChrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (chooser != null) chooser.onReceiveValue(null);
            chooser = callback;
            Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType("*/*");
            pick.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {"video/*", "audio/*", "image/*", "application/octet-stream"});
            pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(pick, PICK_FILES);
            } catch (ActivityNotFoundException e) {
                chooser = null;
                return false;
            }
            return true;
        }

        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            runOnUiThread(() -> {
                boolean wantsMicrophone = false;
                for (String r : request.getResources()) wantsMicrophone |= PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r);
                if (!wantsMicrophone || !isEditor(request.getOrigin())) {
                    request.deny();
                } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else {
                    microphoneRequest = request;
                    requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, ASK_MICROPHONE);
                }
            });
        }
    }

    /** Logs whether the page reached the engine (also what the emulator test in CI waits for). */
    private void probe() {
        handler.postDelayed(() -> {
            if (web == null) return;
            web.evaluateJavascript(
                    "(function(){try{var c=document.createElement('canvas');var l=window.jamcut&&window.jamcut.live;return JSON.stringify({connected:!!(l&&l.state.connected),screen:(l&&l.state.appState||{}).screen||null,webgl2:!!c.getContext('webgl2')})}catch(e){return String(e)}})()",
                    value -> {
                        Log.i(TAG, "editor state " + value);
                        boolean connected = value != null && value.contains("connected\\\":true");
                        if (connected) importShares();
                        else if (++probes < 60) probe();
                    });
        }, 1000);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_FILES || chooser == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                files = new Uri[clip.getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = clip.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                files = new Uri[] {data.getData()};
            }
        }
        chooser.onReceiveValue(files);
        chooser = null;
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request != ASK_MICROPHONE || microphoneRequest == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) microphoneRequest.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        else microphoneRequest.deny();
        microphoneRequest = null;
    }

    // ---- Files shared to the app ("Open with" / "Share") ---------------------------------------

    private void collectShares(Intent intent) {
        SharedFiles.collect(intent, pendingShares);
    }

    /** Copy shared files into the workspace's inbox (the home screen lists it), and into the open project if there is one. */
    private void importShares() {
        if (pendingShares.isEmpty()) return;
        final List<Uri> uris = new ArrayList<>(pendingShares);
        pendingShares.clear();
        SharedFiles.importToInbox(this, engine.workspace(), uris, paths -> bridge.event("received", paths));
    }

    // ---- Saving an export -----------------------------------------------------------------------

    /** The page's Download button: save a file from the workspace to the device's shared storage. */
    private void saveExport(Uri url, String mime) {
        if (!isEditor(url)) return;
        String path = url.getQueryParameter("path");
        if (path != null) SharedFiles.saveExport(this, engine.workspace(), path, mime);
    }

    // ---- The start-up screen ---------------------------------------------------------------------

    private void showEditor() {
        if (editorShown) return;
        editorShown = true;
        web.setVisibility(View.VISIBLE);
        splash.fadeOut(() -> editorShown);
    }

    private void showError(String message) {
        if (web != null) web.setVisibility(View.INVISIBLE);
        splash.showError(message, engine.recentLog());
    }

    private void restart() {
        splash.showStarting();
        engine.stop();
        engine.start(this);
    }

    private FrameLayout.LayoutParams match() {
        return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

}
