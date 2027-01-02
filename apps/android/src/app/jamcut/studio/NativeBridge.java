package app.jamcut.studio;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The editor page's link to Android. The page gets one end of a message channel, addressed to the
 * editor's own origin: Android drops the message when any other page is loaded, and frames inside a
 * page never see it. (addJavascriptInterface would show the link to every page and frame.)
 *
 * Messages are JSON. Page to app: {id, method, params} starts a request, {id, cancel: true} stops it.
 * App to page: {id, progress: 0..1}, then {id, result} or {id, error}, and {event, data} at any time.
 * Everything here runs on the UI thread; methods move long work elsewhere themselves.
 */
final class NativeBridge {
    /** The page waits for a message with this text and takes the port that comes with it. */
    static final String HELLO = "jamcut-native";
    private static final String TAG = Engine.TAG;

    interface Method {
        void run(JSONObject params, Request request) throws JSONException;
    }

    /** One request from the page. Answers may come from any thread; only the first one counts. */
    final class Request {
        private final int id;
        private final WebMessagePort from;
        private boolean answered;
        private volatile boolean cancelled;

        private Request(int id, WebMessagePort from) {
            this.id = id;
            this.from = from;
        }

        boolean cancelled() {
            return cancelled;
        }

        void progress(double value) {
            view.post(() -> {
                if (!answered) send(from, message("progress", Math.max(0, Math.min(1, value))));
            });
        }

        void result(Object value) {
            finish("result", value);
        }

        void error(String text) {
            finish("error", text == null ? "It did not work" : text);
        }

        private void finish(String key, Object value) {
            view.post(() -> {
                if (answered) return;
                answered = true;
                running.remove(id);
                send(from, message(key, value));
            });
        }

        private JSONObject message(String key, Object value) {
            try {
                return new JSONObject().put("id", id).put(key, value);
            } catch (JSONException e) {
                throw new IllegalStateException(e);
            }
        }
    }

    private final WebView view;
    private final Map<String, Method> methods = new LinkedHashMap<>();
    private final Map<Integer, Request> running = new HashMap<>();
    /** Events from before the page was there. */
    private final List<JSONObject> waiting = new ArrayList<>();
    private WebMessagePort port;

    NativeBridge(WebView view) {
        this.view = view;
    }

    NativeBridge on(String method, Method run) {
        methods.put(method, run);
        return this;
    }

    /** Give the page now in the view its end of the link, if it is the editor at `origin`. */
    void connect(String origin) {
        disconnect();
        WebMessagePort[] ends = offer(view, origin);
        port = ends[0];
        final WebMessagePort mine = port;
        mine.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override
            public void onMessage(WebMessagePort from, WebMessage message) {
                if (mine == port) receive(mine, message.getData());
            }
        });
        for (JSONObject event : waiting) send(port, event);
        waiting.clear();
    }

    /** What the page asked for stops with it. */
    void disconnect() {
        for (Request r : running.values()) r.cancelled = true;
        running.clear();
        if (port != null) port.close();
        port = null;
    }

    static WebMessagePort[] offer(WebView view, String origin) {
        WebMessagePort[] ends = view.createWebMessageChannel();
        view.postWebMessage(new WebMessage(HELLO, new WebMessagePort[] {ends[1]}), Uri.parse(origin));
        return ends;
    }

    void event(String name, Object data) {
        try {
            JSONObject event = new JSONObject().put("event", name).put("data", data);
            if (port == null) waiting.add(event);
            else send(port, event);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private void receive(WebMessagePort from, String text) {
        int id;
        JSONObject message;
        try {
            message = new JSONObject(text);
            id = message.getInt("id");
        } catch (JSONException | NullPointerException e) {
            Log.w(TAG, "unreadable message from the page");
            return;
        }
        if (message.optBoolean("cancel")) {
            Request r = running.get(id);
            if (r != null) r.cancelled = true;
            return;
        }
        Request request = new Request(id, from);
        running.put(id, request);
        String name = message.optString("method");
        if (name.equals("features")) {
            request.result(new JSONArray(methods.keySet()));
            return;
        }
        Method method = methods.get(name);
        if (method == null) {
            request.error("This version of the app cannot do that: " + name);
            return;
        }
        try {
            JSONObject params = message.optJSONObject("params");
            method.run(params == null ? new JSONObject() : params, request);
        } catch (JSONException | RuntimeException e) {
            Log.w(TAG, name + " failed", e);
            request.error(e.getMessage());
        }
    }

    private void send(WebMessagePort to, JSONObject message) {
        try {
            if (to == port) to.postMessage(new WebMessage(message.toString()));
        } catch (IllegalStateException e) {
            Log.i(TAG, "the page is gone");
        }
    }

    /**
     * Checks the promise above on this device: offers the link to a page from another origin and to
     * one from the editor's, and reports which of them got it. The emulator test asks for this.
     */
    static void checkOrigins(android.content.Context context, String origin, Request request) {
        final JSONObject seen = new JSONObject();
        // The test pages are never shown, and a view that is not in a window holds on to what is posted to it.
        final Handler main = new Handler(Looper.getMainLooper());
        final String[][] pages = {{"editor", origin}, {"other", "https://example.com/"}};
        for (String[] page : pages) {
            final WebView probe = new WebView(context);
            probe.getSettings().setJavaScriptEnabled(true);
            probe.getSettings().setBlockNetworkLoads(true);
            probe.setWebViewClient(new android.webkit.WebViewClient() {
                private boolean offered;

                @Override
                public void onPageFinished(WebView v, String url) {
                    if (offered) return;
                    offered = true;
                    final WebMessagePort[] ends = offer(v, origin);
                    main.postDelayed(() -> v.evaluateJavascript("String(location.origin)+' '+window.got", value -> {
                        try {
                            seen.put(page[0], value.contains(" true"));
                            seen.put(page[0] + "Page", value);
                        } catch (JSONException e) {
                            throw new IllegalStateException(e);
                        }
                        ends[0].close();
                        v.destroy();
                        if (seen.length() == pages.length * 2) request.result(seen);
                    }), 1500);
                }
            });
            probe.loadDataWithBaseURL(page[1], "<script>window.got=false;addEventListener('message',function(e){if(e.data==='" + HELLO + "'&&e.ports.length)window.got=true})</script>", "text/html", "utf-8", null);
        }
    }
}
