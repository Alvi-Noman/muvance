package com.muvance.chat;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;

/**
 * Plays the ringtone (and vibrates) for an incoming call, like a phone app does.
 *
 * Android's own notification sound isn't used for calls: Android mutes notification sounds just
 * after a call (it still thinks one is going on) and turns down an app that alerts several times
 * in a row, so a second call often rang silently. Playing it here, on the ringtone volume, avoids
 * both. Silent mode, vibrate mode and Do not disturb are respected.
 *
 * It stops when the call is answered, declined, missed or answered elsewhere (CallAlerts.stop),
 * and in any case after the ringing time (a timer, and an alarm in case the app was paused).
 */
final class RingPlayer {
    private RingPlayer() {}

    private static final long[] VIBRATION = {0, 800, 600};

    private static MediaPlayer player;
    private static Vibrator vibrator;
    private static AudioFocusRequest focus;
    private static String ringing;
    private static Context appContext;
    private static final Handler handler = new Handler(Looper.getMainLooper());
    private static final Runnable timeUp = () -> stopAll(null);

    /** Starts ringing for the call with this notification tag (stopping any other). */
    static synchronized void start(Context context, String tag) {
        Context app = context.getApplicationContext();
        stopAll(app);
        appContext = app;
        ringing = tag;

        AudioManager audio = app.getSystemService(AudioManager.class);
        NotificationManager nm = app.getSystemService(NotificationManager.class);
        boolean doNotDisturb = nm != null
                && nm.getCurrentInterruptionFilter() > NotificationManager.INTERRUPTION_FILTER_ALL;
        int mode = audio == null ? AudioManager.RINGER_MODE_NORMAL : audio.getRingerMode();
        if (doNotDisturb || mode == AudioManager.RINGER_MODE_SILENT) return;

        if (mode == AudioManager.RINGER_MODE_NORMAL) {
            AudioAttributes attributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
            try {
                MediaPlayer p = new MediaPlayer();
                p.setAudioAttributes(attributes);
                p.setDataSource(app, CallAlerts.ringtone(app));
                p.setLooping(true);
                p.prepare();
                if (audio != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    // Music and videos go quiet while it rings.
                    focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                            .setAudioAttributes(attributes)
                            .build();
                    audio.requestAudioFocus(focus);
                }
                p.start();
                player = p;
            } catch (Exception e) {
                player = null;
            }
        }

        vibrator = app.getSystemService(Vibrator.class);
        if (vibrator != null && vibrator.hasVibrator()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(VIBRATION, 0));
            } else {
                vibrator.vibrate(VIBRATION, 0);
            }
        }

        handler.postDelayed(timeUp, CallAlerts.RING_MS);
        // If Android pauses the app meanwhile, an alarm still stops it.
        AlarmManager alarms = app.getSystemService(AlarmManager.class);
        if (alarms != null) {
            alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    SystemClock.elapsedRealtime() + CallAlerts.RING_MS, stopIntent(app));
        }
    }

    /** Stops ringing for this call (if it's the one ringing). */
    static synchronized void stop(Context context, String tag) {
        if (tag != null && tag.equals(ringing)) stopAll(context);
    }

    static synchronized void stopAll(Context given) {
        Context context = given != null ? given : appContext;
        handler.removeCallbacks(timeUp);
        if (player != null) {
            try {
                player.stop();
            } catch (IllegalStateException ignored) {
                // Already stopped.
            }
            player.release();
            player = null;
        }
        if (vibrator != null) {
            vibrator.cancel();
            vibrator = null;
        }
        if (context != null) {
            AudioManager audio = context.getApplicationContext().getSystemService(AudioManager.class);
            if (audio != null && focus != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audio.abandonAudioFocusRequest(focus);
            }
            AlarmManager alarms = context.getApplicationContext().getSystemService(AlarmManager.class);
            if (alarms != null) alarms.cancel(stopIntent(context.getApplicationContext()));
        }
        focus = null;
        ringing = null;
    }

    private static PendingIntent stopIntent(Context app) {
        return PendingIntent.getBroadcast(app, 0, new Intent(app, StopReceiver.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** The alarm's end of the ringing time. */
    public static class StopReceiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            stopAll(context);
        }
    }
}
