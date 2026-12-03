package com.shamsoft.clinicflow;

import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ClinicFlowRingtone")
public class ClinicFlowRingtonePlugin extends Plugin {
    private static final String PREFS = "clinicflow_notification_preferences";
    private static final String KEY_URI = "notification_sound_uri";

    @PluginMethod
    public void pick(PluginCall call) {
        Uri current = getSavedUri();
        Intent intent = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_NOTIFICATION);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Choose ClinicFlow notification sound");
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
        if (current != null) intent.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, current);
        startActivityForResult(call, intent, "pickResult");
    }

    @ActivityCallback
    private void pickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) {
            JSObject out = new JSObject();
            out.put("cancelled", true);
            call.resolve(out);
            return;
        }
        Uri uri = result.getData().getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
        saveUri(uri);
        JSObject out = new JSObject();
        out.put("cancelled", false);
        out.put("soundUri", uri == null ? "" : uri.toString());
        out.put("soundName", titleFor(uri));
        call.resolve(out);
    }

    @PluginMethod
    public void current(PluginCall call) {
        Uri uri = getSavedUri();
        JSObject out = new JSObject();
        out.put("soundUri", uri == null ? "" : uri.toString());
        out.put("soundName", titleFor(uri));
        call.resolve(out);
    }

    @PluginMethod
    public void createChannel(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            JSObject out = new JSObject();
            out.put("created", true);
            call.resolve(out);
            return;
        }
        String id = call.getString("channelId", "clinicflow-notices");
        String name = call.getString("name", "ClinicFlow notifications");
        String sound = call.getString("soundUri", "");
        NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        Uri uri = sound == null || sound.isEmpty() ? getSavedUri() : Uri.parse(sound);
        NotificationChannel channel = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
        channel.enableVibration(true);
        if (uri != null) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            channel.setSound(uri, attrs);
        } else {
            channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), null);
        }
        manager.createNotificationChannel(channel);
        JSObject out = new JSObject();
        out.put("created", true);
        out.put("channelId", id);
        call.resolve(out);
    }

    private Uri getSavedUri() {
        String raw = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_URI, "");
        if (raw == null || raw.isEmpty()) return null;
        try { return Uri.parse(raw); } catch (Exception e) { return null; }
    }

    private void saveUri(Uri uri) {
        SharedPreferences.Editor edit = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        edit.putString(KEY_URI, uri == null ? "" : uri.toString());
        edit.apply();
    }

    private String titleFor(Uri uri) {
        if (uri == null) return "Default notification sound";
        try {
            Ringtone ringtone = RingtoneManager.getRingtone(getContext(), uri);
            return ringtone == null ? "Selected sound" : ringtone.getTitle(getContext());
        } catch (Exception e) { return "Selected sound"; }
    }
}
