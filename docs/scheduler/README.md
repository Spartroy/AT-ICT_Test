# Content Scheduler

Teacher-only module at **Teacher portal > Content** (`/teacher-dashboard/content`). Five tabs, kept in the URL: `?tab=calendar|list|library|production|playbook`. The week (`week=`), format filter (`fmt=`), library filters (`type=`, `status=`, `q=`), sort (`sort=desc`) and the open dialog (`post=12` or `item=Reel:N9`) are in the query string too, so a link opens the same view for another teacher.

## How it is built (and where it differs from the brief)

The site is React (CRA) + Express + MongoDB, not Next.js + SQL. See [00-findings.md](00-findings.md) for the mapping. In short:

| Part | Where |
|---|---|
| Collections (`schedulerItem`, `schedulerFile`, `schedulerPost`, `schedulerNote`, `schedulerMetric`) | `backend/models/scheduler/` |
| API, all under `/api/scheduler`, teacher only | `backend/routes/schedulerRoutes.js`, `controllers/schedulerController.js` |
| Rules (status transitions, swap, reschedule, 3-hour conflicts, Up next, 48-hour warning) | `backend/services/schedulerRules.js` |
| Cairo time (UTC storage, DST-safe) | `backend/utils/cairoTime.js`, `client/src/lib/cairoTime.js` |
| Private files + signed links | `backend/utils/schedulerStorage.js` |
| CSV and .ics export | `backend/services/schedulerExport.js` |
| Daily 18:00 Cairo reminder | `backend/services/schedulerReminders.js`, run by the existing notification tick |
| Page | `client/src/Pages/teacher/content/` |

### Access
`protect` + `teacherOnly` on every route. Students and parents get 403, anonymous gets 401, assistants get 403 (no assistant area covers `/api/scheduler`, and the assistant gate denies unknown URLs). The page is inside the teacher portal route (`ProtectedRoute`), and the nav item and route only exist for the `teacher` role. Tests: `backend/tests/scheduler.integration.test.js` (every route, every role) and `client/src/Pages/teacher/content/contentAccess.test.jsx`.

### Private files
Thumbnails, downloads (PDF/JPG/TXT) and the PPTX decks are copied to `backend/private/scheduler/` (git-ignored; override with `SCHEDULER_FILES_DIR`). They are never in `public/`. The API embeds a **signed link** (HMAC with `JWT_SECRET`, valid 6 hours) in every file entry, so `<img>` and plain downloads work; the same URL without the signature needs a teacher's bearer token. Downloads are sent with `Content-Disposition: attachment` and the original file name.

> **Deploy note.** The API runs on Railway, whose disk is wiped on each deploy. Mount a volume and set `SCHEDULER_FILES_DIR` to it, or run the seed script again after deploying. Moving to object storage later only needs `streamFile` and the seed's `store()` changed.

## Seeding

The pack is not stored in the repo (the captions and files are drafts of unpublished posts).

```powershell
cd backend
node scripts/seed-scheduler.js --pack "C:\path\to\AT-ICT_Scheduler_Pack" --uri "<your MongoDB URI>"
```

`--uri` defaults to `MONGO_URI` (the name the server uses) in `backend/.env`, and `--pack` to `SCHEDULER_PACK_DIR`. The script creates 128 items, 40 posts, 272 file records (100 previews, 128 downloads, 42 carousel PPTX, 2 master decks) and 8 list/setting rows, and copies the files. **Run it as often as you like:** every write is an upsert, posts and lists are insert-only, so it never undoes a status, a date, a swap, a resolved warning or an edited list (checked in `scheduler.integration.test.js` and by running it twice on the real pack).

Hook singles (21) show the "Singles Attention" deck as their editable PPTX; the two master decks are on the Library tab under **Source decks**.

## Day to day

- **Mark as posted / Undo**: in the dialog. Saved on the server with who and when, an optional Instagram link, and the progress bar and Up next update at once (rolled back if the server refuses).
- **Reschedule**: drag a card to another day (keeps the time) or set date and time in the dialog (Cairo time). Past times are refused unless the post is already posted. Posts within 3 hours of each other trigger a warning.
- **Swap content**: dialog > Swap content. Same format only (reels may take a motion graphic); an item already in another post is refused; the old item returns to the Bank (an item is "in the Bank" when no post points at it).
- **Warnings** stay until **Resolve** (with a note). An unresolved warning on a post due in the next 48 hours shows a red banner on the Up next bar.
- **Playbook and Production checklist** are editable lists stored in the database (the prototype text is the starting content).
- **Numbers (phase 2)**: after a post is posted, type in Insights numbers on the Playbook tab; the Sunday review totals a week and shows best and lowest post.
- **Exports**: CSV and .ics (unposted posts, Cairo time, 15-minute alert) from the page header.
- **Reminder**: switch on under Playbook > Daily reminder. At 18:00 Cairo you get one notification per post due in the next 24 hours.

## Adding content later

Not built yet (by design, as asked). The data model needs no code change for it: add a `SchedulerItem` (+ `SchedulerFile` rows) and a `SchedulerPost` pointing at `(itemType, itemId)`. A form for this, and a "Schedule this" button that picks a free slot from the rhythm, would be a new route plus a dialog.

## Tests

```powershell
cd backend ; npx jest tests/scheduler            # rules, Cairo time, exports, reminders, API + role guard (in-memory MongoDB)
cd ../client ; npx react-scripts test --watchAll=false src/Pages/teacher/content src/lib/cairoTime
```
