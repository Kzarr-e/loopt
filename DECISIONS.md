# Decisions

Judgment calls made while building, so they're easy to revisit.

## Phase 1

**Next.js 16 without "Cache Components".** The new Next.js template turns on a
caching mode that prerenders pages. Every Loopt screen shows live data, so it's
off and every page renders fresh on each request (`dynamic = "force-dynamic"`).

**Prisma 6 (not 7/8).** Prisma 7+ needs extra "driver adapter" setup for SQLite.
Version 6 works with a plain `DATABASE_URL`, which is simpler for now. Revisit
when moving to Postgres.

**Database resets.** Prisma blocks destructive commands like `db push
--force-reset` when an AI agent runs them. `npm run setup` therefore uses a
plain `db push`, and `npm run db:seed` clears and refills the demo data itself.
`npm run db:reset` is there for you to run by hand if the schema ever needs a
full wipe.

**Login.** Auth.js (NextAuth v5) with an email-only sign-in for local
development: any email that belongs to a coordinator in the database works. No
passwords. Real sign-in (Google/Microsoft SSO) comes with Phase 3.

**Sessions in a loop run back-to-back for the candidate.** Buffers protect the
*interviewer's* calendar (they need free time before/after), not the candidate's.

**One person per loop.** An interviewer is never put in two sessions of the same
loop.

**Search window.** From 24 hours from now, 14 days ahead by default (7–30
selectable). Start times every 30 minutes.

**Picking the "top" options.** Default 8 options, at most 2 per day, at least 90
minutes apart on the same day, spread round-robin across days so the candidate
gets a real choice of days. Within a day, times inside the candidate's 8am–8pm
come first. Times outside those hours are still offered (marked for the
coordinator) because some loops — e.g. LA interviewers with a Hyderabad
candidate — have no other option.

**Fair load.** The qualified person with the fewest interviews *this week* (in
their own time zone, Monday–Sunday) is picked first; ties go to fewest today,
then name.

**What counts toward load limits.** Interviews Loopt booked, plus interviews
already on the calendar (seeded as "interview" blocks). Holds block time but do
**not** count toward load — one request can hold the same person in up to 8
options, and only one will be booked. Booking re-checks load limits at the
moment the candidate confirms.

**Shadows** are added only for sessions with a required skill, only if an
in-training person is free and under their limits, and never block a time.

**Holds.** Sending places a hold for every interviewer in every option (24 h
default, `Organization.holdHours`). Other candidates' searches treat holds as
busy. Expired holds are released whenever a page loads (no background job
needed yet); the request moves to *Needs attention* and the candidate link says
"these times expired, ask for new times".

**Re-check before booking.** When the candidate confirms, Loopt re-checks the
same interviewers. If one became busy, it picks a qualified substitute for that
exact time; if nobody fits, the candidate is asked to pick another time.

**Status "held" vs "sent".** With holds on (the default) a sent request is
`held`; `sent` is used only if hold time is set to 0.

**Time zone names.** Shown as EST/IST/BST where a common short name exists,
otherwise like GMT+4.

**Emails** are saved to the Outbox (Message table) with a per-request reply-to
address (`reply+<requestId>@loopt.dev`) ready for Phase 2/3 inbound replies.

**Not in Phase 1:** parallel sessions (`canBeParallel` is stored but not used
yet), rooms booking, candidate reschedule/cancel (Phase 2).

## Interviewers by email (added 2026-12-12)

**Add interviewers by company email, like GoodTime.** Kay's direction: type a
coworker's work email and Loopt should see their availability without them
doing anything. For Phase 3 this means the **main** way to connect calendars is
a one-time company-wide connection (Google Workspace admin approval or Microsoft
365 admin consent, free/busy only, events created from a shared scheduling@
calendar). "Each interviewer connects their own calendar" becomes the
**fallback** (small companies with no admin, people outside the company). This
replaces the per-interviewer OAuth plan in CLAUDE.md Phase 3.

**Free/busy only, even for coordinators.** The week view shows calendar time as
plain "Busy" — that's all a real company free/busy feed provides. Loopt's own
interviews and holds are labelled (Loopt created them). Meeting titles in the
demo data are never shown.

**No calendar → never auto-scheduled.** Someone Loopt can't find (outside the
company domain, or a typo) can still be added, but is saved with calendar
"none" and left out of the engine. Guessing they're free would cause
double-bookings. Shown with an amber "No calendar · not scheduled" label.

**Typos are caught, not guessed.** An address that isn't found is compared
with known addresses; a near miss (1–2 letters) gets a "Did you mean …?"
button. Bulk add skips anything not found and reports why.

**Demo directory.** In mock mode `Organization.emailDomain` (acme.test) plus a
list of 8 extra Acme employees in `src/lib/calendar/mock-directory.ts` stand in
for the company directory. Adding one generates a realistic fake calendar,
deterministic per email.

**Email can't be edited.** A different email is a different calendar; add a
new interviewer instead and pause the old one. "Pause scheduling" (inactive)
is used instead of delete so past interviews keep their history.

**Overnight working hours** (e.g. 22:00–06:00) aren't supported yet; the form
asks for hours that end at least 1 hour after they start on the same day.

## Candidate review before scheduling (added 2026-12-12)

**Only approved candidates can be scheduled.** Kay's direction: the job shows
everyone who applied, but New request lists only candidates a recruiter or
hiring manager approved. Statuses: *Waiting for review* → *Approved to
interview* → (or) *Not moving forward*. This is a human decision; Loopt never
judges or ranks candidates.

**Approval is for a specific stage.** "Approved for Onsite loop" (not just
"approved") so New request fills in the stage by itself and nobody schedules
the wrong round. To move someone on, approve them for the next stage (the
picker suggests the next stage not yet booked).

**Enforced in the scheduling service, not just the screen.** Sending times
refuses a candidate who isn't approved, or is approved for another stage. It
also refuses a second live request for the same candidate and stage; a request
that was waiting on the coordinator ("none of these work", expired) is closed
automatically when new times are sent.

**Hiring manager approves with one click.** "Ask Sarah to approve" emails the
job's hiring manager a private link (like the candidate link: no login, the
secret in the URL is the key). They pick a stage or "Not moving forward", can
add a note, and the coordinator gets an email. The link shows the decision
afterwards and can't be used to decide twice. Reconsidering resets it.

**Not moving forward** withdraws any times still waiting on the candidate
(holds released, so interviewers get the time back). A booked interview is not
cancelled automatically, because that emails the candidate; the coordinator
decides.

**"Approve & schedule"** approves and opens New request with the candidate and
stage already filled in: one click from "waiting for review" to "here are the
best times".

## Calendars: what the interviewer has to do

Availability comes from the interviewer's real calendar (free/busy), not from
them filling in a form. Working hours come from their calendar settings when
available (otherwise the company default) and can be adjusted. Manually given
availability is optional and only narrows things down; it never replaces the
calendar.
