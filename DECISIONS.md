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
