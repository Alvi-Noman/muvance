# Muvance To-do

`todo.muvance.com`: a board per client (5 + 5 on a computer, one after another on a phone), with
tasks, notes, checklists, repeats and timed alerts. It works offline: everything is kept on the
device (IndexedDB) and synced with the API (`/api/todo/sync`) when there's a connection.

- Sign-in is the Muvance account (shared cookie); signed out, it goes to accounts.<domain>.
- Alerts: the open app alerts by itself (offline too); a closed app gets a Web Push from the API.
- Managers (owner/admin) can open every teammate's boards.

```
npm run dev -w @muvance/todo   # http://localhost:5179 (API on :4000)
```

## Activity

The Activity tab shows what each person did, day by day (Day, Week or Month): tasks they ticked off
in To-do (every time, for repeating tasks: `doneLog`) and their calls, notes, stage changes,
meetings and follow-ups on leads in the Admin CRM (`GET /api/todo/activity`). Everyone sees their
own; managers see anyone's, or the whole team at once. Export: a PDF report in the Muvance document
style (the print dialog, "Save as PDF"), a CSV for Excel, or the phone's share sheet.

## Android app

`apps/todo-app` is the Android app (a Trusted Web Activity, like Muvance Chat's). Tasks set to ring
ring like an alarm there, full screen, even with the app closed. See its README. The download is
`public/downloads/muvance-todo.apk`; `public/.well-known/assetlinks.json` lets it open full screen.
