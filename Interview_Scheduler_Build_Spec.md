# Interview Scheduler — Build Spec for Claude Code

> **Before you start (one time)**
> - Install **Node.js (LTS version)** from nodejs.org and **Git** from git-scm.com.
> - Install Claude Code (Mac/Linux: `curl -fsSL https://claude.ai/install.sh | bash`, Windows PowerShell: `irm https://claude.ai/install.ps1 | iex`), open a new terminal and check with `claude --version`.
> - Make a free GitHub account so your code is backed up online.
>
> **How to use this file (for Kay)**
> 1. Make a new empty folder, e.g. `interview-scheduler`, and save this file inside it as `SPEC.md`.
> 2. Open a terminal in that folder and run `claude`.
> 3. Press `Shift+Tab` until it says **plan** mode, then paste this first message:
>    `Read SPEC.md. Create a CLAUDE.md that points to SPEC.md and holds the project rules, set up git, then plan Phase 1 only. Explain the plan in simple words before writing any code.`
> 4. When the plan looks right, approve it and let it build. Ask it to stop when Phase 1's checklist passes.
> 5. **After every working step, say: `commit this with a clear message`.** That's your save point. If something breaks later, you can go back.
> 6. Test it yourself using the "Try it yourself" list at the end of each phase. Write down what feels wrong.
> 7. Tell Claude Code what to change, then type `/clear` (fresh start, it re-reads CLAUDE.md) and say: `Phase 1 is done. Plan Phase 2.`
>
> Don't build all phases at once. Each phase must work before the next starts.

---

## 1. What we are building

A web app for **recruiting coordinators** that schedules candidate interviews across interviewers' calendars (Google, Outlook/Microsoft 365), lets candidates pick their own time, and handles the messy parts: panel interviews, reschedules, interviewer cancellations, substitute interviewers, time zones, and outside staffing agencies.

Working name: **LoopDesk** (placeholder, easy to rename).

**Users**
- **Coordinator / Recruiter**: creates scheduling requests, manages everything. Main user.
- **Interviewer / Hiring Manager**: connects calendar once; gets invites; can decline.
- **Candidate**: no account. Gets a private link, picks a time, can reschedule.
- **Agency recruiter (later phase)**: outside company that needs a client hiring manager's availability without seeing their calendar.

**Rules that never change**
- Candidates and agencies only ever see **free/busy slots**, never event titles or details.
- AI never judges, scores, ranks, or rejects candidates. AI only helps with logistics and writing.
- A human (coordinator) approves anything the AI suggests before it is sent, unless the coordinator turns on auto-send for that action.

---

## 2. Tech stack (keep it simple)

- **Next.js (App Router) + TypeScript** for the whole app (frontend and backend in one).
- **Tailwind CSS** for styling.
- **Prisma** with **SQLite** for local development (switch to Postgres later for hosting).
- **NextAuth (Auth.js)** for coordinator login.
- **Calendar provider layer** with three adapters behind one interface:
  - `MockCalendarProvider` (fake calendars with seed data; used in Phase 1 so nothing needs Google/Microsoft setup)
  - `GoogleCalendarProvider` (Google Calendar API: free/busy + create events + Meet links)
  - `MicrosoftCalendarProvider` (Microsoft Graph: getSchedule + create events + Teams links)
- **Email**: during development, write emails to a local "Outbox" page in the app instead of really sending. Later use Resend or SMTP.
- **AI**: Anthropic Claude API, behind a single `ai.ts` helper. Use only when an `ANTHROPIC_API_KEY` is set; otherwise features fall back to manual.
- **Time zones**: store everything in UTC; use `date-fns-tz` or `luxon` to display in each person's zone.

Put all secrets in `.env.local` and include a `.env.example` with every variable listed and explained.

---

## 3. Data model (starting point)

- **Organization**: name, default time zone, working hours.
- **User** (coordinator): name, email, role.
- **Interviewer**: name, email, time zone, calendar provider + encrypted tokens, working hours, `maxInterviewsPerWeek`, `maxInterviewsPerDay`, active/inactive.
- **InterviewerSkill**: tags like `java`, `system-design`, `hiring-manager`, `culture`; each with level `qualified` or `in-training` (shadowing).
- **Job**: title, department, hiring manager, interview plan.
- **InterviewPlan** → list of **InterviewStage** (e.g. "Phone screen", "Onsite loop").
- **InterviewSession** (inside a stage): name, duration, required skill tag, number of interviewers, order position, `canBeParallel`, buffer before/after, video or in-person, room.
- **Candidate**: name, email, phone, time zone (detected or entered), job.
- **ScheduleRequest**: candidate + stage, status (`draft`, `sent`, `held`, `booked`, `reschedule_requested`, `needs_attention`, `cancelled`, `completed`), secure token for candidate link, expiry date.
- **SlotHold**: tentative hold on interviewers' time while a candidate decides; expires automatically (default 24h, configurable).
- **Booking**: final times per session, assigned interviewers, calendar event IDs per provider, video link, ICS file.
- **Message**: every email/text sent or drafted (to, subject, body, status `draft|approved|sent`, created by `human|ai`).
- **AuditLog**: who did what and when (including AI suggestions and approvals).

---

## 4. Build phases

### Phase 1 — Core scheduling with fake calendars (no Google/Microsoft yet)

Goal: the full flow works end to end using seeded fake calendars.

Build:
1. Project setup, database, login for a coordinator (simple email login is fine for local).
2. Seed script: 1 org, 2 jobs, 8 interviewers in different time zones (NY, Chicago, LA, London, Hyderabad) with realistic busy blocks for the next 3 weeks, skills, some `in-training`, 5 candidates.
3. Coordinator screens:
   - **Dashboard**: list of schedule requests grouped by status, with "needs attention" at top.
   - **Interviewers**: list, skills, weekly load (e.g. "3 of 5 interviews this week").
   - **Jobs & interview plans**: create a plan with sessions (single interview or a panel loop).
   - **New schedule request**: pick candidate + stage → app shows available options → "Send to candidate".
4. **Availability engine** (most important code; write unit tests):
   - Find times when every required session can happen, in order, inside everyone's working hours, respecting buffers, daily/weekly load limits, and existing holds.
   - For a session needing a skill tag, pick from qualified interviewers; spread load fairly (prefer the person with fewest interviews this week).
   - Optionally add an `in-training` shadow interviewer when one is free (never required).
   - Return the top options (default 6–10) for the candidate to choose from.
5. **Candidate page** (public, opened by secure token link, mobile-friendly):
   - Shows options in the candidate's own time zone (auto-detected, with a dropdown to change).
   - Candidate picks one → booking created → confirmation page + email in Outbox with .ics file.
   - "None of these work" button → free-text box ("I'm free Tuesday after 3pm my time") → request goes to `needs_attention` for the coordinator.
6. **Holds**: when options are sent, place tentative holds; holds expire after the time limit; expired holds release automatically and the candidate link shows "these times expired, ask for new times".
7. **Outbox page**: shows every email the app "sent" so Kay can read them.

✅ Phase 1 checklist (Claude Code must verify):
- Unit tests for the availability engine pass, including: panel of 3 in order, buffers, time zones across NY/Hyderabad, daylight-saving week, load limits, no options available.
- Full flow works in the browser: create request → open candidate link → book → booking shows on dashboard and in Outbox.

🧪 Try it yourself:
- Schedule a 3-person panel. Does it look like what you used to build at Salesforce?
- Book as a candidate on your phone. Is it clear and fast?
- Make a candidate in Hyderabad and interviewers in LA. Are the times shown correctly to each person?

---

### Phase 2 — Reschedules, cancellations, substitutes

Build:
1. **Candidate reschedule**: link in confirmation email → pick new time from fresh options → old events removed, new ones created, everyone notified. Limit reschedules (default 2) then route to coordinator.
2. **Candidate cancel / withdraw** with optional reason.
3. **Interviewer declines** (simulate with a "Decline" button on a fake interviewer view in Phase 2; real calendar decline detection in Phase 3):
   - App finds **substitute interviewers** with the same skill who are free at the same time and under their load limit.
   - Shows coordinator: "Priya declined. 3 substitutes available: A, B, C. [Swap with A]". One click swaps and notifies everyone.
   - If no substitute exists → offer the candidate new times automatically, or flag for coordinator.
4. **Reminders**: candidate reminder 24h and 2h before; interviewer reminder with candidate name, resume link placeholder, and interview focus.
5. **Needs attention rules**: candidate hasn't picked a time in 48h; hold about to expire; interviewer declined; reschedule limit reached.
6. **Response Inbox + Alerts (Kay's feature, top priority)**: so the coordinator never has to dig through email to find out who declined or asked to move an interview.
   - **Alerts bell** in the top bar with a **red badge** showing the number of unresolved responses. Also a browser notification (with sound option) when a new one arrives.
   - **Response Inbox page**: one list of every response to every invite, newest and most urgent first. Each row shows: who (candidate / interviewer / hiring manager), which candidate and interview, what happened, when, and the interview date.
   - **Response types**, each with its own color/icon:
     - 🔴 **Declined** (by interviewer, hiring manager, or candidate)
     - 🟠 **Asked for a new time** (a reply like "can we move this to 3pm?", or a calendar "propose new time")
     - 🟡 **Tentative / Maybe**
     - 🔵 **Question or other reply** (e.g. "Is this on Zoom or in person?")
     - 🟢 **Accepted** (shown quietly, no red badge)
   - **Urgency**: anything about an interview in the next 24–48 hours goes to the top and stays red until handled.
   - **One-click actions** on each row: *Find substitute* (for interviewer declines), *Offer new times* (for candidate declines or move requests), *Accept the suggested time* (when the requested time works for everyone), *Reply* (with an AI-drafted reply in Phase 4), *Mark resolved*.
   - Each response also appears on that candidate's **timeline**, so the full history is in one place.
   - **How replies reach the app (important)**: every invite and email the app sends uses a **unique reply-to address per schedule request** (e.g. `reply+<requestId>@<app-domain>`), so when anyone hits "Reply", the message goes straight into the app, matched to the right candidate and interview. A copy can optionally be forwarded to the coordinator's email.
   - **Settings**: which alerts make a sound, optional daily summary email, optional Slack/text alert for interviews happening today.
   - In Phase 2, simulate everything: buttons on fake interviewer and candidate views to "Decline", "Propose new time" and "Reply with message".

🧪 Try it yourself: cancel an interviewer 1 hour before a panel. How many clicks did it take to fix? It should be one or two.
🧪 Try it yourself: send 5 invites, then simulate 2 declines and 1 "can we move to 4pm?" reply. Without opening any email, can you see all three in the app within seconds and fix each one?

---

### Phase 3 — Real calendars (Google + Microsoft)

Build:
1. Interviewers connect calendars via OAuth (Google and Microsoft). Request the **smallest permissions** possible (free/busy read + create/update events the app owns).
2. Encrypt stored tokens. Handle token refresh and "calendar disconnected" errors (flag interviewer as `needs reconnect` and notify coordinator).
3. Read real free/busy; create real events with Google Meet or Teams links (Zoom as a later add-on).
4. Detect real RSVP responses (accepted, declined, tentative, proposed new time) on every event the app created, using Google Calendar push notifications and Microsoft Graph change notifications (fall back to checking every few minutes), and feed them into the **Response Inbox + Alerts** from Phase 2. Create events from one organizer account (e.g. a shared `scheduling@` calendar) so all responses come back to the app.
5. Set up real inbound email for the unique reply-to addresses (e.g. via an inbound email service such as Resend inbound, Postmark or SendGrid Inbound Parse) so real email replies land in the Response Inbox, matched to the right request. Explain the setup simply in `SETUP_EMAIL.md`.
5. Keep `MockCalendarProvider` available behind a setting so demos still work without real accounts.
6. Write a short `SETUP_CALENDARS.md` explaining, step by step in simple words, how to create the Google Cloud project and Microsoft Entra (Azure) app registration and where to paste the keys.

🧪 Try it yourself: connect your own Google calendar and a free Outlook.com calendar as two "interviewers". Book a real interview between them.

---

### Phase 4 — AI assistant (logistics only)

All AI output is shown as a **draft** for the coordinator to approve, with an "auto-send" toggle per action type.

1. **Understand messy replies**: when a candidate writes free text ("Tuesday after 3 my time but not Wednesday"), AI turns it into structured time windows in the candidate's time zone, then the availability engine finds matching options. Show the coordinator what the AI understood before acting.
2. **Email inbox mode** (simulated inbox first): paste or forward a candidate/interviewer email → AI classifies (availability, reschedule request, question, cancellation) and proposes the next action.
3. **Draft messages**: confirmation, reschedule, apology for changes, and status-update emails written in a friendly, professional tone, editable before sending.
4. **Substitute suggestions explained**: "Suggest Arjun: same skill, free, only 1 interview this week."
5. Log every AI suggestion and whether a human approved, edited, or rejected it.

🧪 Try it yourself: type 10 realistic, messy candidate replies (including Hinglish and typos). How many did the AI get right?

---

### Phase 5 — Agency mode (the possible gap in the market)

For staffing agency recruiters who can't see their client's calendar.

1. Agency creates a **Client** and invites a client hiring manager by email.
2. Hiring manager gets a magic link and chooses either:
   - connect calendar **one time for free/busy only** (agency never sees details), or
   - simply click/drag their available times on a weekly grid.
3. Agency sends the candidate a booking link based on that availability. The booking creates the event on the hiring manager's calendar (or emails them an invite if not connected).
4. Agency dashboard shows all candidates across all clients.

🧪 Try it yourself: think back to Randstad. Would this have saved you emails? Show it to 2–3 agency recruiters and ask.

---

### Phase 6 — Connect to an ATS + polish for a demo

1. **CSV import** of candidates and jobs (works with any ATS export).
2. **Greenhouse Harvest API** integration stub: pull candidates in a stage; write back scheduled interviews. Keep behind a setting; document what keys are needed.
3. **Analytics page**: time from "request created" to "booked", number of reschedules, interviewer load per week, candidates waiting.
4. **Demo mode**: one button resets the database to a clean seeded demo so Kay can record a 60–90 second video.
5. Basic deploy guide (Vercel + hosted Postgres) in `DEPLOY.md`.

---

## 5. Quality rules for Claude Code

- Explain what you're doing in plain English; Kay is not a full-time engineer.
- After each phase: run tests, run the app, and list exactly how to test it in the browser.
- Keep the availability engine in its own folder with thorough unit tests; it's the heart of the product.
- Never expose calendar event titles or details to candidates or agencies.
- Never commit `.env.local` or tokens to git.
- Use clear, friendly UI copy. Mobile-friendly candidate pages.
- When something is a judgment call, pick a sensible default, note it in `DECISIONS.md`, and keep going.

---

## 6. Kay's notes (fill in while testing)

| What I tested | What felt wrong or slow | What I want changed |
|---|---|---|
| | | |
| | | |
