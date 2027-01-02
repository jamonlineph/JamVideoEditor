package app.jamcut.studio;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/**
 * Lets the app picked in the share sheet read the one file being shared. Not exported: an app can
 * only open an address this app granted it, and only for reading.
 */
public class ShareProvider extends ContentProvider {
    private static final String AUTHORITY = "app.jamcut.studio.share";

    /** The address of a workspace file, or null when it may not be shared. */
    static Uri uriFor(Context context, File file) {
        try {
            File workspace = Engine.get(context).workspace().getCanonicalFile();
            String root = workspace.getPath() + File.separator;
            File real = file.getCanonicalFile();
            if (!real.isFile() || !real.getPath().startsWith(root)) return null;
            String inside = real.getPath().substring(root.length());
            // Hidden files hold the access token and the editor's own state.
            for (String part : inside.split(File.separator)) if (part.startsWith(".")) return null;
            return new Uri.Builder().scheme("content").authority(AUTHORITY).path(inside).build();
        } catch (IOException e) {
            return null;
        }
    }

    private File file(Uri uri) throws FileNotFoundException {
        String path = uri.getPath();
        File f = path == null ? null : new File(Engine.get(getContext()).workspace(), path);
        if (f == null || uriFor(getContext(), f) == null) throw new FileNotFoundException(String.valueOf(uri));
        return f;
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new SecurityException("read only");
        return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        String[] columns = projection == null ? new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : projection;
        MatrixCursor cursor = new MatrixCursor(columns, 1);
        try {
            File f = file(uri);
            MatrixCursor.RowBuilder row = cursor.newRow();
            for (String c : columns) row.add(OpenableColumns.DISPLAY_NAME.equals(c) ? f.getName() : OpenableColumns.SIZE.equals(c) ? f.length() : null);
        } catch (FileNotFoundException e) {
            /* an empty answer */
        }
        return cursor;
    }

    @Override
    public String getType(Uri uri) {
        return SharedFiles.guessType(String.valueOf(uri.getLastPathSegment()));
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int delete(Uri uri, String selection, String[] args) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] args) {
        throw new UnsupportedOperationException();
    }
}
