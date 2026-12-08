# Muvance To-do Android app

The Android app for `https://todo.muvance.com`. It's a Trusted Web Activity, like the Muvance Chat
app: it opens the To-do site full screen in the phone's Chrome engine. So everything works as on the
website (offline, reminders, sync), and changes to the site reach the app as soon as they deploy,
with no new version.

Download: https://todo.muvance.com/downloads/muvance-todo.apk (also in To-do under your picture →
Get the Android app).

## Why an app

A website can only show a notification when a reminder comes: one short sound, then silence. Tasks
set to **ring** (in a task's Alert: Ring) need to keep ringing until you act, even with the app
closed. The app does that:

- The site sends a ringing task's reminder titled `⏰ <task>`, tagged `todo:<task id>`, with the
  buttons Done and Snooze 10 min. Chrome hands it to the app (`DelegationService`), and the app
  replaces it with its own (`TaskAlarms.java`).
- It plays the Muvance ringtone itself (`RingPlayer.java`, `res/raw/ringtone.wav`) on the alarm
  volume, looping, and vibrates, for up to a minute or until you act. Silent mode (no sound, no
  vibration), vibrate mode (vibration only) and Do not disturb are respected.
- It wakes the phone with a full-screen alarm (`AlarmActivity`), even when it's locked: the task,
  Snooze 10 min, Done, and Open the task. Done and Snooze press Chrome's own buttons, so the site
  does them; with the app closed, its service worker does them on the server
  (`POST /api/todo/items/:id/done|snooze`), so they work from the lock screen.
- Reminders that don't ring show as normal notifications with To-do's name and icon.

Android 14 and later may ask to allow full-screen notifications (Settings → Apps → Muvance To-do);
without it the task still rings, as a pop-up instead of full screen.

## How it opens full screen

Android checks `https://todo.muvance.com/.well-known/assetlinks.json`
(`apps/todo/public/.well-known/assetlinks.json`) for the app's signing certificate. If it matches,
there's no address bar.

## Build the install file

Needs Docker, and no Java or Android tools:

```sh
bash apps/todo-app/build-apk.sh
```

The signed file lands at `~/muvance-todo.apk`, and is copied to `apps/todo/public/downloads/`.
Commit and push that file to update the public download.

It's signed with the same key as the other Muvance apps (`~/muvance-android.keystore`). **Back it
up**: without it, phones can't update the app, and the fingerprint in `assetlinks.json` must match.

To release a change to the app itself (icon, name, the alarm), raise `versionCode` in
`android/app/build.gradle` and build again.
