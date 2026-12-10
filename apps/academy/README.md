# Muvance Academy

`academy.muvance.com`: the team's courses. Videos, audio, PDFs, files, links and articles, with
everyone's own progress and private notes.

- Sign-in is the Muvance account (shared cookie); signed out, it goes to accounts.<domain> and back
  to the same page.
- **Library** and lessons: everyone, published courses only. **Studio** (make courses, upload) and
  **Team** (everyone's progress): owners and admins.
- API: `/api/academy` (`apps/api/src/modules/academy`). Files are on the server's disk at
  `ACADEMY_FILES_DIR`, sent in 8 MB pieces (up to 5 GB a file) that carry on after a dropped
  connection, and played in parts. They are played as uploaded, not converted: upload videos as MP4
  (H.264), ideally 1080p or smaller.
- An upload is refused when it would leave the disk under `ACADEMY_MIN_FREE_GB` (5). Files no course
  uses are deleted after a day.

```
npm run dev -w @muvance/academy   # http://localhost:5180 (API on :4000)
```
