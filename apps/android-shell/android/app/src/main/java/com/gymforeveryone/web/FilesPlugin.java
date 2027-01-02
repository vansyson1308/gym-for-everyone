package com.gymforeveryone.web;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.List;

/**
 * Files the page made (result card, avatar clip, workout export) leave the
 * app only where the person sends them (docs/adr/0037-android-package.md):
 * Android's share sheet, or a place picked in Android's own "save" screen.
 * A WebView has neither Web Share nor blob downloads. No storage permission
 * is needed for either. Called by apps/web-demo/src/lib/share/androidFiles.ts.
 */
@CapacitorPlugin(name = "GfeFiles")
public class FilesPlugin extends Plugin {

    /** The only folder FileProvider may share (res/xml/file_paths.xml). */
    private static final String DIR = "shared";
    private static final List<String> TYPES = Arrays.asList("image/png", "video/mp4", "video/webm", "application/json");

    @PluginMethod
    public void share(PluginCall call) {
        File file = write(call);
        if (file == null) return;
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(call.getString("type"));
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        // The read grant reaches the chosen app (and the sheet's preview) through the clip data.
        send.setClipData(ClipData.newRawUri(file.getName(), uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve(outcome("shared"));
        } catch (ActivityNotFoundException e) {
            call.reject("no app to share with", e);
        }
    }

    @PluginMethod
    public void save(PluginCall call) {
        File file = write(call);
        if (file == null) return;
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        create.addCategory(Intent.CATEGORY_OPENABLE);
        create.setType(call.getString("type"));
        create.putExtra(Intent.EXTRA_TITLE, file.getName());
        try {
            startActivityForResult(call, create, "saved");
        } catch (ActivityNotFoundException e) {
            call.reject("no app to save with", e);
        }
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri to = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || to == null) {
            call.resolve(outcome("cancelled"));
            return;
        }
        execute(() -> {
            try (
                InputStream in = new FileInputStream(new File(dir(), call.getString("name", "")));
                OutputStream out = getContext().getContentResolver().openOutputStream(to)
            ) {
                if (out == null) throw new IOException("no output stream");
                byte[] buffer = new byte[64 * 1024];
                for (int n = in.read(buffer); n > 0; n = in.read(buffer)) out.write(buffer, 0, n);
            } catch (IOException | SecurityException e) {
                call.reject("could not write the file", e);
                return;
            }
            call.resolve(outcome("downloaded"));
        });
    }

    private File dir() {
        return new File(getContext().getCacheDir(), DIR);
    }

    /** The call's file in the cache, or null after a reject. */
    private File write(PluginCall call) {
        String name = call.getString("name", "");
        String base64 = call.getString("base64");
        // A plain file name only: nothing that could point outside DIR.
        if (!name.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,99}") || !TYPES.contains(call.getString("type")) || base64 == null) {
            call.reject("bad file");
            return null;
        }
        // Android keeps the call's options while another screen is on top;
        // megabytes there would crash the app (TransactionTooLargeException).
        call.getData().remove("base64");
        File dir = dir();
        // Only the newest file is kept.
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        File file = new File(dir, name);
        if (!dir.isDirectory() && !dir.mkdirs()) {
            call.reject("no cache folder");
            return null;
        }
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(Base64.decode(base64, Base64.DEFAULT));
            return file;
        } catch (IOException | IllegalArgumentException e) {
            call.reject("could not keep the file", e);
            return null;
        }
    }

    private static JSObject outcome(String what) {
        return new JSObject().put("outcome", what);
    }
}
