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
            } catch (RuntimeException e) {
                // Anything unexpected: show the site's own notification instead.
            }
        }
        // Messages, and "Missed call" (which replaces a ringing call and so stops it).
        return super.onNotifyNotificationWithChannel(platformTag, platformId, notification, channelName);
    }
}
