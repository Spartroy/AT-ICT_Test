# Open questions and things not done

## Needs your decision
1. **Where the private files live in production.** Railway's disk is not persistent. Pick a mounted volume (set `SCHEDULER_FILES_DIR`) or object storage (small change, see README).
2. **Wording flagged in the data, left as it is** (content is data): N15 mentions a free session ("confirm or cut"); N13 and N16 have no ending; N9 and N21 mention "2 groups" and "5 months". These are the prototype's own warnings; resolve them in the app. Two captions use the word "price" in a non-offer sense ("tell you more than the price"): please check them.
3. **Numbers.** "Students taught, average grade, years teaching" are listed in the Playbook as still needed, as in the prototype.
4. **Image count.** The brief says 101 thumbnails; the pack has 100 and every one is used by a library item.
5. **Proof post (post 40, 25 Dec).** It shows "Waiting for student message and name permission" and cannot hold a library item (the fallback is B11, as its note says). Say if you want it swappable.
6. **Admin accounts.** The portal route lets `admin` in, but this module is teacher-only (API 403, no nav item), as asked.

## Not done or not verified
- **Lighthouse and a full screen-reader pass.** Not run. Checked: contrast of the format colours and text (all above 4.5:1, white on purple 5.7, red 5.8, green 5.0), no horizontal overflow at 390/768/1440 (automated), the dialog's focus trap/Esc/return (the portal's existing dialog). Calendar drag and drop is mouse only; the keyboard route is the dialog's Reschedule fields. I did not tab through every control by hand.
- **Mobile calendar** is a vertical list of days (one column below 900 px), reached by the same cards. Drag and drop on touch screens is not supported; use the dialog.
- **Screenshots** are in `screens/` (1440, 768, 390 for each tab and the dialog), taken from a local run with seeded test data, not production.
- **`.ics` line folding** counts characters, not bytes, so a very long Arabic line may fold a few bytes late; calendar apps accept this.
- **Brand system.** The brand migration is a separate unmerged branch, so this page uses the portal's own tokens plus the brand reds and format colours instead of the three kits. Swap it over after that branch merges.
- **Rate limit** is 60 writes per minute per IP on the module's write routes; adjust in `schedulerRoutes.js`.
- **"Future-proofing" form** (create an item, "Schedule this") is designed for, not built.
- **Week-label drift.** After dragging a post to another week, its stored `week` number is unchanged; the calendar, list and review group by real date (the review groups by the stored number).
