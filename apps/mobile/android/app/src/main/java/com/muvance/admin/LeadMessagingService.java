package com.muvance.admin;

import android.app.ActivityManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Builds the new lead notification here, because a notification sent by Firebase can't have buttons.
 * While the app is open, the admin handles the alert itself instead (see notifications/push.ts).
 */
public class LeadMessagingService extends MessagingService {

    private static final String CHANNEL_ID = "new-leads";
    /** A teammate handed you a task: its own channel, so it rings with its own sound. */
    private static final String ASSIGNMENT_CHANNEL_ID = "assignments";
    /** Someone under 4 lac wants the Growth Starter plan: its own channel and sound too. */
    private static final String GROWTH_CHANNEL_ID = "growth-leads";

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        Map<String, String> data = message.getData();
        String leadId = data.get("leadId");
        if (leadId == null || isInForeground()) {
            super.onMessageReceived(message);
            return;
        }

        String kind = data.get("kind");
        boolean assignment = "assignment".equals(kind);
        boolean growth = "growth".equals(kind);
        createChannels();
        int id = (assignment ? "a" + leadId : leadId).hashCode();
        String messageId = message.getMessageId() == null ? leadId : message.getMessageId();
        String channel = assignment ? ASSIGNMENT_CHANNEL_ID : growth ? GROWTH_CHANNEL_ID : CHANNEL_ID;
        String sound = assignment ? "assignment" : growth ? "growth_lead" : "new_lead";

        NotificationCompat.Builder notification = new NotificationCompat.Builder(this, channel)
            .setSmallIcon(R.drawable.ic_stat_new_lead)
            .setContentTitle(data.get("title"))
            .setContentText(data.get("body"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(data.get("body")))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setSound(soundUri(sound))
            .setAutoCancel(true)
            .setContentIntent(openApp(id, messageId, leadId, kind, "open"));
        // New leads get a Requalify button; reminders and assignments just open the lead.
        if (kind == null) {
            notification.addAction(0, "Requalify", openApp(id + 1, messageId, leadId, null, "disqualify"));
        }

        NotificationManagerCompat manager = NotificationManagerCompat.from(this);
        if (manager.areNotificationsEnabled()) {
            try {
                manager.notify(id, notification.build());
            } catch (SecurityException ignored) {
                // Permission was turned off in the moment since the check above.
            }
        }
    }

    /** The push plugin reports these extras to the admin, which opens the right page. */
    private PendingIntent openApp(int requestCode, String messageId, String leadId, String kind, String action) {
        Intent intent = new Intent(this, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("google.message_id", messageId)
            .putExtra("leadId", leadId)
            .putExtra("action", action)
            .putExtra(MainActivity.EXTRA_NOTIFICATION_ID, leadId.hashCode());
        // The admin opens the Under 4 lac page, not a lead, for these.
        if (kind != null) intent.putExtra("kind", kind);
        return PendingIntent.getActivity(this, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private Uri soundUri(String name) {
        return Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + getPackageName() + "/raw/" + name);
    }

    /** Does nothing for channels that exist: Android locks a channel's sound once it's created. */
    private void createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        createChannel(CHANNEL_ID, "New leads", "Plays a sound when someone books a call.", "new_lead");
        createChannel(ASSIGNMENT_CHANNEL_ID, "Assigned to you", "Rings when a teammate hands you a lead or a task.", "assignment");
        createChannel(GROWTH_CHANNEL_ID, "Under 4 lac", "Plays when someone under 4 lac wants the Growth Starter plan.", "growth_lead");
    }

    private void createChannel(String id, String name, String description, String sound) {
        NotificationChannel channel = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription(description);
        channel.setSound(
            soundUri(sound),
            new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        );
        channel.enableVibration(true);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    private boolean isInForeground() {
        ActivityManager.RunningAppProcessInfo info = new ActivityManager.RunningAppProcessInfo();
        ActivityManager.getMyMemoryState(info);
        return info.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND;
    }
}
