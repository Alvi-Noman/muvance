package com.muvance.todo;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;

/**
 * Tasks set to ring, as an alarm clock shows them: the Muvance ringtone rings (and the phone
 * vibrates) until the task is marked done, snoozed or opened, and a full-screen alarm wakes the
 * phone, even when it's locked.
 *
 * The To-do site sends a ringing task's reminder as a notification titled "⏰ <task>" with the tag
 * "todo:<task id>" and the buttons "Done" and "Snooze 10 min". Chrome hands it to the app (see
 * DelegationService), and this turns it into a ringing alarm. The buttons are Chrome's own, so the
 * site does the work (ticks the task off, or snoozes it) as it does for any notification.
 */
final class TaskAlarms {
    private TaskAlarms() {}

    /** Channels can't be changed once made: a new id if the sound or importance ever changes. */
    static final String CHANNEL = "task_alarms_v1";
    /** Marks our ringing notification, so the alarm screen knows it's still ringing. */
    static final String EXTRA_RINGING = "com.muvance.todo.RINGING";
    /** How long it rings before it gives up (it stays in the notifications). */
    static final long RING_MS = 60_000;

    private static final String RING_MARK = "⏰";

    /** A ringing task's reminder? */
    static boolean isAlarm(String platformTag, Notification n) {
        return platformTag != null && platformTag.contains("todo:") && title(n).startsWith(RING_MARK);
    }

    static String title(Notification n) {
        CharSequence t = n.extras == null ? null : n.extras.getCharSequence(Notification.EXTRA_TITLE);
        return t == null ? "" : t.toString();
    }

    /** The task, without the ⏰ the site puts in front of it. */
    static String task(Notification n) {
        String t = title(n);
        return t.startsWith(RING_MARK) ? t.substring(RING_MARK.length()).trim() : t;
    }

    static String text(Notification n) {
        CharSequence t = n.extras == null ? null : n.extras.getCharSequence(Notification.EXTRA_TEXT);
        return t == null ? "" : t.toString();
    }

    /** One of Chrome's buttons on the site's notification ("Done", "Snooze 10 min"). */
    static PendingIntent chromeAction(Notification n, String startsWith) {
        if (n.actions == null) return null;
        for (Notification.Action a : n.actions) {
            if (a.title != null && a.title.toString().toLowerCase().startsWith(startsWith)) {
                return a.actionIntent;
            }
        }
        return null;
    }

    static Uri ringtone(Context context) {
        return Uri.parse("android.resource://" + context.getPackageName() + "/" + R.raw.ringtone);
    }

    private static void ensureChannel(NotificationManager nm) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel channel =
                new NotificationChannel(CHANNEL, "Ringing tasks", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Tasks you set to ring, like an alarm");
        // The ringtone and vibration come from RingPlayer, so they loop until you act.
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
    }

    /** Shows a ringing alarm in place of the site's notification (same tag and id). */
    static void ring(Context context, String platformTag, int platformId, Notification original) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        ensureChannel(nm);

        String task = task(original);
        String when = text(original);
        PendingIntent done = chromeAction(original, "done");
        PendingIntent snooze = chromeAction(original, "snooze");

        Intent screen = new Intent(context, AlarmActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                .putExtra(AlarmActivity.EXTRA_TAG, platformTag)
                .putExtra(AlarmActivity.EXTRA_ID, platformId)
                .putExtra(AlarmActivity.EXTRA_TASK, task)
                .putExtra(AlarmActivity.EXTRA_WHEN, when)
                .putExtra(AlarmActivity.EXTRA_DONE, done)
                .putExtra(AlarmActivity.EXTRA_SNOOZE, snooze)
                .putExtra(AlarmActivity.EXTRA_OPEN, original.contentIntent);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        int code = platformTag.hashCode();
        PendingIntent show = PendingIntent.getActivity(context, code, screen, flags);
        PendingIntent doneHere = PendingIntent.getActivity(context, code + 1,
                new Intent(screen).setAction(AlarmActivity.ACTION_DONE), flags);
        PendingIntent snoozeHere = PendingIntent.getActivity(context, code + 2,
                new Intent(screen).setAction(AlarmActivity.ACTION_SNOOZE), flags);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, CHANNEL)
                : new Notification.Builder(context).setPriority(Notification.PRIORITY_MAX);
        b.setSmallIcon(R.drawable.ic_notification)
                .setColor(0xFF2F5BFF)
                .setContentTitle(task)
                .setContentText(when.isEmpty() ? "Muvance To-do" : when)
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(show)
                .setFullScreenIntent(show, true)
                .setDeleteIntent(PendingIntent.getBroadcast(context, code + 3,
                        new Intent(context, RingPlayer.StopReceiver.class), flags));
        if (snooze != null) {
            b.addAction(new Notification.Action.Builder(
                    Icon.createWithResource(context, R.drawable.ic_notification), "Snooze 10 min",
                    snoozeHere).build());
        }
        if (done != null) {
            b.addAction(new Notification.Action.Builder(
                    Icon.createWithResource(context, R.drawable.ic_notification), "Done",
                    doneHere).build());
        }

        Bundle extras = new Bundle();
        extras.putBoolean(EXTRA_RINGING, true);
        b.addExtras(extras);

        nm.notify(platformTag, platformId, b.build());
        RingPlayer.start(context, platformTag);
    }

    static void stop(Context context, String platformTag, int platformId) {
        RingPlayer.stop(context, platformTag);
        context.getSystemService(NotificationManager.class).cancel(platformTag, platformId);
    }

    /** Still showing? (Not done, snoozed, opened or swiped away.) */
    static boolean isShowing(Context context, String platformTag, int platformId) {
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
