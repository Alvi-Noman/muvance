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
