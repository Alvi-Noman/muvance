package com.muvance.chat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Person;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Incoming calls, as a phone call app shows them: the Muvance ringtone rings (and the phone
 * vibrates) until the call is answered, declined or missed, and a full-screen Answer / Decline
 * screen wakes the phone, even when it's locked.
 *
 * The chat site sends a call as a notification titled "Incoming voice call" (or video call) with
 * the tag "call:<conversation id>:<call id>". Chrome hands it to the app (see DelegationService),
 * and this turns it into a ringing call. The same tag later says "missed", "answered" or
 * "declined", which replaces it and stops the ringing.
 */
final class CallAlerts {
    private CallAlerts() {}

    /** Channels can't be changed once made: a new id if the sound or importance ever changes. */
    static final String CHANNEL = "incoming_calls_v1";
    /** Marks our ringing notification, so the call screen knows it's still ringing. */
    static final String EXTRA_RINGING = "com.muvance.chat.RINGING";
    /** How long a call rings before the site calls it missed (a little longer, to be safe). */
    static final long RING_MS = 55_000;

    static final String SITE = "https://chat.muvance.com";
    private static final Pattern TAG = Pattern.compile("call:([0-9a-f]{24}):([0-9a-f]{24})");

    /** The conversation and call in a notification's tag, or null if it isn't a call. */
    static String[] callIds(String platformTag) {
        if (platformTag == null) return null;
        Matcher m = TAG.matcher(platformTag);
        return m.find() ? new String[] {m.group(1), m.group(2)} : null;
    }

    static boolean isIncoming(Notification n) {
        String title = title(n);
        return title.startsWith("Incoming ") && title.endsWith(" call");
    }

    /** "Call answered" / "Call declined": answered on another device. */
    static boolean isStop(Notification n) {
        String title = title(n);
        return title.equals("Call answered") || title.equals("Call declined");
    }

    static String title(Notification n) {
        CharSequence t = n.extras == null ? null : n.extras.getCharSequence(Notification.EXTRA_TITLE);
        return t == null ? "" : t.toString();
    }

    static String text(Notification n) {
        CharSequence t = n.extras == null ? null : n.extras.getCharSequence(Notification.EXTRA_TEXT);
        return t == null ? "" : t.toString();
    }

    /** Chrome's own "Decline" button: tells the site (which ends a direct call). */
    static PendingIntent chromeDecline(Notification n) {
        if (n.actions == null) return null;
        for (Notification.Action a : n.actions) {
            if (a.title != null && a.title.toString().equalsIgnoreCase("Decline")) return a.actionIntent;
        }
        return null;
    }

    /** The page that answers the call when it opens. */
    static Uri answerUrl(String spaceId, String callId) {
        return Uri.parse(SITE + "/c/" + spaceId + "?answer=" + callId);
    }

    private static void ensureChannel(Context context, NotificationManager nm) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel channel =
                new NotificationChannel(CHANNEL, "Incoming calls", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Rings when someone calls you in Muvance Chat");
        channel.setSound(ringtone(context), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[] {0, 800, 600, 800, 600});
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
    }

    static Uri ringtone(Context context) {
        return Uri.parse("android.resource://" + context.getPackageName() + "/" + R.raw.ringtone);
    }

    /** Shows a ringing call in place of the site's notification (same tag and id). */
    @SuppressWarnings("deprecation")
    static void ring(Context context, String platformTag, int platformId, Notification original,
            String spaceId, String callId) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        ensureChannel(context, nm);

        String title = title(original);
        String caller = text(original);
        boolean video = title.contains("video");
        Icon picture = original.getLargeIcon();

        Intent screen = new Intent(context, IncomingCallActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                .putExtra(IncomingCallActivity.EXTRA_TAG, platformTag)
                .putExtra(IncomingCallActivity.EXTRA_ID, platformId)
                .putExtra(IncomingCallActivity.EXTRA_SPACE, spaceId)
                .putExtra(IncomingCallActivity.EXTRA_CALL, callId)
                .putExtra(IncomingCallActivity.EXTRA_TITLE, title)
                .putExtra(IncomingCallActivity.EXTRA_CALLER, caller)
                .putExtra(IncomingCallActivity.EXTRA_PICTURE, picture)
                .putExtra(IncomingCallActivity.EXTRA_DECLINE, chromeDecline(original));
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        int code = platformTag.hashCode();
        PendingIntent show = PendingIntent.getActivity(context, code, screen, flags);
        PendingIntent answer = PendingIntent.getActivity(context, code + 1,
                new Intent(screen).setAction(IncomingCallActivity.ACTION_ANSWER), flags);
        PendingIntent decline = PendingIntent.getActivity(context, code + 2,
                new Intent(screen).setAction(IncomingCallActivity.ACTION_DECLINE), flags);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, CHANNEL)
                : new Notification.Builder(context)
                        .setPriority(Notification.PRIORITY_MAX)
                        .setSound(ringtone(context), AudioManager.STREAM_RING)
                        .setVibrate(new long[] {0, 800, 600, 800, 600});
        b.setSmallIcon(R.drawable.ic_notification)
                .setColor(0xFF2F5BFF)
                .setContentTitle(title)
                .setContentText(caller)
                .setCategory(Notification.CATEGORY_CALL)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(show)
                .setFullScreenIntent(show, true);
        if (picture != null) b.setLargeIcon(picture);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) b.setTimeoutAfter(RING_MS);

        Bundle extras = new Bundle();
        extras.putBoolean(EXTRA_RINGING, true);
        b.addExtras(extras);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Android's own incoming-call look, with its Answer and Decline buttons.
            Person.Builder person = new Person.Builder().setName(caller).setImportant(true);
            if (picture != null) person.setIcon(picture);
            b.setStyle(Notification.CallStyle.forIncomingCall(person.build(), decline, answer)
                    .setIsVideo(video));
        } else {
            b.addAction(new Notification.Action.Builder(
                    Icon.createWithResource(context, R.drawable.ic_call_end), "Decline", decline).build());
            b.addAction(new Notification.Action.Builder(
                    Icon.createWithResource(context, R.drawable.ic_call), "Answer", answer).build());
        }

        Notification n = b.build();
        // Keeps ringing (the sound repeats) until the notification goes.
        n.flags |= Notification.FLAG_INSISTENT;
        nm.notify(platformTag, platformId, n);
    }

    static void stop(Context context, String platformTag, int platformId) {
        context.getSystemService(NotificationManager.class).cancel(platformTag, platformId);
    }

    /** Still ringing? (Not answered, declined, missed or timed out.) */
    static boolean isRinging(Context context, String platformTag, int platformId) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        for (StatusBarNotification s : nm.getActiveNotifications()) {
            if (s.getId() == platformId && platformTag.equals(s.getTag())
                    && s.getNotification().extras.getBoolean(EXTRA_RINGING)) {
                return true;
            }
        }
        return false;
    }
}
