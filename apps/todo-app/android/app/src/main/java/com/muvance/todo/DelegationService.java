package com.muvance.todo;

import android.app.Notification;

/**
 * Lets Chrome hand the site's notifications (and Android 13's notification permission) to the app,
 * so reminders show with Muvance To-do's name and icon.
 *
 * Tasks set to ring are the exception: they ring like an alarm until you act (see TaskAlarms).
 */
public class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {

    @Override
    public boolean onNotifyNotificationWithChannel(String platformTag, int platformId,
            Notification notification, String channelName) {
        if (TaskAlarms.isAlarm(platformTag, notification)) {
            try {
                TaskAlarms.ring(this, platformTag, platformId, notification);
                return true;
            } catch (RuntimeException e) {
                // Anything unexpected: show the site's own notification instead.
            }
        }
        // Reminders that don't ring: a normal notification (the phone's sound, once).
        return super.onNotifyNotificationWithChannel(platformTag, platformId, notification, channelName);
    }

    /** The site closed the notification (ticked off or snoozed on another device): stop ringing. */
    @Override
    public void onCancelNotification(String platformTag, int platformId) {
        RingPlayer.stop(this, platformTag);
        super.onCancelNotification(platformTag, platformId);
    }
}
