# Findings (before coding)

The brief assumes a Postgres/Next.js site (Vercel Blob, Supabase, RLS, server actions, zod). This repo is different, so the brief is adapted as follows.

| Brief says | This repo | What I did |
|---|---|---|
| Next.js route `/teacher/content` | Create React App + react-router; teacher portal at `/teacher-dashboard/*` | Page at `/teacher-dashboard/content` (tab `?tab=`), nav item for teachers only |
| SQL tables + migrations | MongoDB with Mongoose, no migration tool (collections appear on first write) | Four collections (`SchedulerItem`, `SchedulerFile`, `SchedulerPost`, `SchedulerNote`, `SchedulerMetric`); the **seed script is the migration** and is idempotent (upserts keyed by `type+id`, `n`) |
| zod | `express-validator` | express-validator |
| Vercel Cron | Backend runs on Railway as one long-lived process; `services/notificationScheduler.js` ticks every 5 minutes | The daily 18:00 Cairo reminder is added to that tick, deduped with the existing `dedupeKey` |
| Vercel Blob / Supabase Storage | Not used (Cloudinary for uploads, local `uploads/` for some files) | Private folder `backend/private/scheduler/` (git-ignored, location set by `SCHEDULER_FILES_DIR`), served only through an auth-checked route; short-lived HMAC-signed URLs for `<img>` and downloads |
| Role guard + RLS | `protect` + `authorize('teacher')` middleware; assistants run through `assistantGate`, which denies any URL not in `config/assistantAccess.js` | `/api/scheduler/*` is **not** in the assistant map, so assistants are denied by default; students and parents fail `authorize('teacher')` |
| Own auth | JWT in `Authorization: Bearer` | Reused. Signed file URLs exist only because `<img src>` and plain downloads cannot send the header |
| Brand tokens | Brand migration lives on branch `brand-system` (not merged) | Scheduler styles are scoped under `.sch` and use the portal's existing tokens plus the brand reds, so this branch does not depend on that one |

Dates: Egypt observes DST again (UTC+3 in summer). The data is Nov 2026 to Jan 2027 (UTC+2), but all conversions go through `Intl` with `Africa/Cairo`, never a fixed offset.
