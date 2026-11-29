package com.muvance.chat;

import android.app.Notification;

/**
 * Lets Chrome hand the site's notifications (and Android 13's notification permission) to the app,
 * so new messages show with Muvance Chat's name and icon.
 *
 * Calls are the exception: an incoming call rings like a phone call (see CallAlerts), and
 * "answered on another device" just stops it ringing.
 */
public class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {

    @Override
    public boolean onNotifyNotificationWithChannel(String platformTag, int platformId,
            Notification notification, String channelName) {
        String[] call = CallAlerts.callIds(platformTag);
        if (call != null) {
            try {
                if (CallAlerts.isIncoming(notification)) {
                    CallAlerts.ring(this, platformTag, platformId, notification, call[0], call[1]);
                    return true;
                }
                if (CallAlerts.isStop(notification)) {
                    CallAlerts.stop(this, platformTag, platformId);
                    return true;
                }
                // "Missed call": stop ringing; the site's notification replaces the call.
                RingPlayer.stop(this, platformTag);
            } catch (RuntimeException e) {
                // Anything unexpected: show the site's own notification instead.
            }
        }
        // Messages, and "Missed call" (which replaces a ringing call and so stops it).
        return super.onNotifyNotificationWithChannel(platformTag, platformId, notification, channelName);
    }

    /** The site closed the notification (a call answered here, or over): stop ringing. */
    @Override
    public void onCancelNotification(String platformTag, int platformId) {
        RingPlayer.stop(this, platformTag);
        super.onCancelNotification(platformTag, platformId);
    }
}
