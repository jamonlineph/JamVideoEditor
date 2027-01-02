package app.jamcut.studio;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Log;
import android.widget.Toast;

import org.json.JSONArray;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/**
 * Files moving between the app and the rest of the device: files shared to JamCut Studio ("Open
 * with" / "Share") are copied into the workspace's inbox, and exports are saved from the workspace
 * to shared storage (Movies, Music, Pictures or Downloads).
 */
final class SharedFiles {
    private static final String TAG = Engine.TAG;

    private SharedFiles() {}

    /** Add the files an intent shares to `pending`, and mark the intent handled. */
    static void collect(Intent intent, List<Uri> pending) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) pending.add(u);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) pending.addAll(list);
        } else if (Intent.ACTION_VIEW.equals(action) && intent.getData() != null && "content".equals(intent.getData().getScheme())) {
            pending.add(intent.getData());
        }
        intent.setAction(Intent.ACTION_MAIN);
    }

    /**
     * Copy shared files into the workspace's inbox on a background thread, then hand the copied
     * paths to `done` on the UI thread (it is not called when nothing could be copied).
     */
    static void importToInbox(Activity activity, File workspace, List<Uri> uris, Consumer<JSONArray> done) {
        Toast.makeText(activity, "Importing " + uris.size() + (uris.size() == 1 ? " file…" : " files…"), Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            final JSONArray paths = new JSONArray();
            File inbox = new File(workspace, "inbox");
            inbox.mkdirs();
            ContentResolver resolver = activity.getContentResolver();
            for (Uri u : uris) {
                try {
                    File target = unique(inbox, displayName(resolver, u));
                    try (InputStream in = resolver.openInputStream(u); OutputStream out = new FileOutputStream(target)) {
                        copy(in, out);
                    }
                    paths.put(target.getPath());
                } catch (Exception e) {
                    Log.w(TAG, "could not import " + u, e);
                }
            }
            activity.runOnUiThread(() -> {
                if (paths.length() == 0) return;
                done.accept(paths);
                Toast.makeText(activity, "Imported " + paths.length() + (paths.length() == 1 ? " file" : " files"), Toast.LENGTH_SHORT).show();
            });
        }).start();
    }

    /** Offer a workspace file to other apps with Android's share sheet. */
    static void share(Activity activity, String path, NativeBridge.Request request) {
        File file = new File(path);
        Uri uri = ShareProvider.uriFor(activity, file);
        if (uri == null) {
            request.error("That file is not in the editor's workspace");
            return;
        }
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(guessType(file.getName()));
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.setClipData(ClipData.newRawUri(file.getName(), uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        activity.startActivity(Intent.createChooser(send, file.getName()));
        request.result(true);
    }

    /** The WebView's own download, for a page that is not linked to the app yet. */
    static void saveExport(Activity activity, File workspace, String path, String mime) {
        saveExport(activity, workspace, path, mime, null);
    }

    /**
     * Copy a workspace file to Movies (videos), Music, Pictures or Downloads. With a request the page
     * shows the progress and the outcome, and can cancel; without one, short messages do.
     */
    static void saveExport(Activity activity, File workspace, String path, String mime, NativeBridge.Request request) {
        final File file = new File(path);
        try {
            String ws = workspace.getCanonicalPath() + File.separator;
            if (!file.getCanonicalPath().startsWith(ws) || !file.isFile()) {
                if (request != null) request.error("That file is not in the editor's workspace");
                else Toast.makeText(activity, "That file is not in the editor's workspace", Toast.LENGTH_LONG).show();
                return;
            }
        } catch (IOException e) {
            if (request != null) request.error(e.getMessage());
            return;
        }
        final String name = file.getName();
        final String type = mime != null && !mime.isEmpty() && !mime.equals("application/octet-stream") ? mime : guessType(name);
        if (request == null) Toast.makeText(activity, "Saving " + name + "…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            ContentResolver resolver = activity.getContentResolver();
            Uri target = null;
            String problem = null;
            String where;
            Uri collection;
            if (type.startsWith("video/")) {
                collection = MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
                where = Environment.DIRECTORY_MOVIES + "/JamCut Studio";
            } else if (type.startsWith("audio/")) {
                collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
                where = Environment.DIRECTORY_MUSIC + "/JamCut Studio";
            } else if (type.startsWith("image/")) {
                collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                where = Environment.DIRECTORY_PICTURES + "/JamCut Studio";
            } else {
                collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                where = Environment.DIRECTORY_DOWNLOADS;
            }
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(MediaStore.MediaColumns.MIME_TYPE, type);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, where);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                target = resolver.insert(collection, values);
                if (target == null) throw new IOException("the shared storage is not available");
                try (InputStream in = new FileInputStream(file); OutputStream out = resolver.openOutputStream(target)) {
                    copy(in, out, file.length(), request);
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(target, done, null, null);
                Log.i(TAG, "saved " + name + " to " + where);
            } catch (Exception e) {
                problem = e.getMessage();
                if (request == null || !request.cancelled()) Log.w(TAG, "could not save " + name, e);
                if (target != null) resolver.delete(target, null, null);
            }
            final String text = problem == null ? "Saved " + name + " to " + where : "Could not save " + name + ": " + problem;
            if (request == null) activity.runOnUiThread(() -> Toast.makeText(activity, text, Toast.LENGTH_LONG).show());
            else if (problem == null) request.result(where);
            else request.error(request.cancelled() ? "Cancelled" : text);
        }).start();
    }

    private static String displayName(ContentResolver resolver, Uri uri) {
        try (Cursor c = resolver.query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getString(0).replaceAll("[/\\\\\\x00]", "_");
        } catch (Exception e) {
            /* fall through */
        }
        return "shared-" + System.currentTimeMillis();
    }

    private static File unique(File dir, String name) {
        File f = new File(dir, name);
        int dot = name.lastIndexOf('.');
        String stem = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        for (int n = 2; f.exists(); n++) f = new File(dir, stem + " (" + n + ")" + ext);
        return f;
    }

    static String guessType(String name) {
        String n = name.toLowerCase();
        if (n.endsWith(".mp4") || n.endsWith(".m4v")) return "video/mp4";
        if (n.endsWith(".mov")) return "video/quicktime";
        if (n.endsWith(".webm")) return "video/webm";
        if (n.endsWith(".mkv")) return "video/x-matroska";
        if (n.endsWith(".mp3")) return "audio/mpeg";
        if (n.endsWith(".m4a") || n.endsWith(".aac")) return "audio/mp4";
        if (n.endsWith(".wav")) return "audio/wav";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        return "application/octet-stream";
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        copy(in, out, 0, null);
    }

    private static void copy(InputStream in, OutputStream out, long size, NativeBridge.Request request) throws IOException {
        byte[] buffer = new byte[1 << 16];
        long done = 0;
        int told = 0;
        for (int n; (n = in.read(buffer)) > 0; ) {
            out.write(buffer, 0, n);
            if (request == null) continue;
            if (request.cancelled()) throw new IOException("Cancelled");
            done += n;
            int percent = size > 0 ? (int) (100 * done / size) : 0;
            if (percent > told) request.progress((told = percent) / 100.0);
        }
    }
}
