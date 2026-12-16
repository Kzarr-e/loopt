# Try Loopt yourself — 8 scenarios (about 30 minutes)

Each scenario says what to click and what you should see. Tick the box if it
worked, and jot down anything that felt slow or confusing. That feedback is
exactly what makes Loopt easier than GoodTime.

## Before you start (every time you want a clean slate)

In the terminal, inside the project folder:

```bash
npm run db:seed
```

```bash
npm run dev
```

Open http://localhost:3000 and sign in as **coordinator@loopt.dev** (no password in demo mode).

**The demo world:** Acme Robotics, 8 interviewers in New York, Chicago, Los Angeles, London
and Hyderabad, 2 jobs and 8 candidates. Their calendars are fake but realistic. Emails
aren't really sent; they land in the **Outbox** tab, where you can read them and click
their links.

**Acting as someone else:** to play the candidate or the hiring manager, open the link
from their email in the Outbox (or use **Open as candidate ↗** on a request). To feel
it like a phone, press `Cmd + Option + I` in Chrome and click the phone icon.

---

## 1. A new applicant: approve and schedule a phone screen yourself

*Sophie Laurent (London) applied for Senior Backend Engineer.*

1. **Candidates** → tab **Waiting for review**. Note that Sophie is there, and that she is
   *not* in **New request** yet.
2. On Sophie's row, leave *Phone screen* selected → **Approve & schedule**.
3. You land on New request with her best times already found. Untick one or two if you like →
   **Send to candidate →**.
4. On the request page → **Open as candidate ↗**. Pick a time → **Confirm this time**.

**You should see:**
- [ ] Step 3 shows up to 8 options in Sophie's time (GMT), each with the interviewer and *their* local time.
- [ ] After confirming: a confirmation page with **Add to calendar**.
- [ ] **Dashboard**: the request shows as *Booked*.
- [ ] **Outbox**: Sophie's "Pick a time" and "Confirmed" emails, plus the interviewer's invite in *their* time zone, each with a 📅 invite.ics.
- [ ] **Interviewers** → the interviewer you got → their week shows a blue block "Sophie Laurent" (use **›** if the interview is next week).

Clicks from "waiting for review" to "times sent": ______

## 2. The hiring manager approves from their phone

*Daniel Okafor (Lagos) applied. You want Sarah (the hiring manager) to decide.*

1. **Jobs & plans** → *Senior Backend Engineer*. Everyone who applied is listed at the top.
2. On Daniel's row → **Ask Sarah to approve**. His row now says "Waiting on Sarah since …".
3. **Outbox** → open the email to sarah.chen@acme.test → click the link in it. You are Sarah now (a phone-sized window looks most realistic).
4. Choose **Onsite loop**, type a note ("Strong resume, skip the phone screen") → **✓ Approve to interview**.
5. Open the same link again.

**You should see:**
- [ ] Sarah's page needs no login and shows only the candidate and the stages.
- [ ] Opening the link again shows the decision; it can't be decided twice.
- [ ] **Outbox**: an email to you, "Sarah Chen approved Daniel Okafor for Onsite loop", with her note.
- [ ] **Dashboard**: *Ready to schedule* went up by one.
- [ ] **New request**: Daniel is now in the list, with *Onsite loop* already filled in.

## 3. A 3-interview onsite loop across time zones

*Ananya Rao is in Hyderabad. The loop is Coding → System design → Hiring manager chat, back to back.*

1. **New request** → *Ananya Rao — Onsite loop*.
2. Look at one option closely, then **Send to candidate →**.
3. **Open as candidate ↗**. In the time-zone box at the top, switch between *India* and *New York*.
4. Pick a time → **Confirm this time**.

**You should see:**
- [ ] Each option lists 3 sessions in order, each with a different interviewer, and sometimes a *(shadow)* in-training interviewer.
- [ ] Each option shows the time for Ananya (IST) and for you (EST); each interviewer's own local time is in brackets.
- [ ] Options outside 8am–8pm for Ananya are flagged.
- [ ] **Outbox**: one invite per interviewer, each written in their own time zone (London, Hyderabad, New York…).

Does this look like what you built at Salesforce? ______

## 4. "None of these work for me"

*Wei Zhang (LA) needs a 3-person leadership panel, all at the same time.*

1. **New request** → *Wei Zhang — Leadership panel*. There are only 2 options (David can do just 1 interview a day), and Loopt suggests a wider search.
2. **Send to candidate →** → **Open as candidate ↗** → **None of these work for me →** → type "I'm free Friday after 2pm my time" → **Send to the recruiting team**.
3. Go to the **Dashboard**.
4. Open the request → **Find new times →** → choose **30 days** → **Send to candidate →**.

**You should see:**
- [ ] After step 2: a red badge on Dashboard, and the request at the top under *Needs attention* with Wei's note.
- [ ] **Outbox**: "Needs attention: Wei Zhang" to you.
- [ ] After step 4: the old request disappears from *Needs attention* (it's replaced automatically) and a new one is waiting on Wei.

Seconds from "candidate replied" to "you saw it": ______

## 5. Holds stop double-booking while a candidate decides

1. **New request** → *Michael Torres — Phone screen* → **Send to candidate →**. Don't book it.
2. Note one interviewer and time from Michael's options.
3. **Interviewers** → open that interviewer → find the amber **"Held · Michael Torres"** block.
4. Approve another phone-screen candidate (Scenario 1 or 2) and open New request for them.

**You should see:**
- [ ] The interviewer's week shows Michael's held slots in amber.
- [ ] The other candidate's options never use the exact interviewer-and-time Michael is holding.
- [ ] Michael's options expire after 24 hours and free up by themselves (you can't easily speed this up yet).

## 6. A candidate is not moving forward

1. With Michael's request still waiting (Scenario 5) → **Candidates** → Michael → **Not moving forward** → add a note → **Confirm: not moving forward**.

**You should see:**
- [ ] A message saying 1 pending request was withdrawn.
- [ ] The interviewer's week no longer shows "Held · Michael Torres".
- [ ] Michael is gone from New request. On the job page he's under *Not moving forward (…)*, with **Reconsider** if you change your mind.

## 7. Add interviewers by email

1. **Interviewers** → **+ Add interviewer** → type `mei.tanaka@acme.test`.
2. Tap **culture** once (can interview) and **system-design** twice (shadow only) → **Add interviewer**.
3. On her page: **›** (next week), then switch **Their time (JST)** ↔ **Acme Robotics time (EST)**.
4. **+ Add interviewer** again → type `rahul.vrema@acme.test` (a typo).
5. Try `someone@gmail.com`.
6. **Paste a list** → paste `nina.patel@acme.test, Lucas Martin <lucas.martin@acme.test>, priya.sharma@acme.test` → **Add everyone**.

**You should see:**
- [ ] Step 1: name, title, Tokyo time zone and 10 AM–6 PM fill in by themselves.
- [ ] Her week: green free time, grey "Busy" (never meeting titles), and the evening/overnight shift when shown in EST.
- [ ] Step 4: "Did you mean rahul.verma@acme.test?"; one click fixes it.
- [ ] Step 5: a warning that Loopt can't see that calendar. If you add them anyway, they're marked "No calendar · not scheduled".
- [ ] Step 6: Nina and Lucas added; Priya skipped as "Already an interviewer".

Clicks to add one person: ______

## 8. The guard rails (try to make a mistake)

- [ ] Fatima Khan (waiting for review) never appears in **New request**.
- [ ] Try to schedule Ananya again while her onsite loop is booked: New request says she "already has a … request" and links to it.
- [ ] An interviewer with no skills shows **+ Add skills** in amber on the Interviewers page.
- [ ] In **Interviewers**, open someone → **Pause scheduling**. They stop appearing in new options until you **Resume scheduling**.

---

## Not built yet (coming next)

- Interviewers declining, finding a substitute, the Response Inbox and alerts (Phase 2)
- Candidate reschedule / cancel links (Phase 2)
- Real Google / Outlook calendars and real emails (Phase 3)

## Your notes

| Scenario | Worked? | Felt slow or confusing | Idea |
| --- | --- | --- | --- |
| 1 | | | |
| 2 | | | |
| 3 | | | |
| 4 | | | |
| 5 | | | |
| 6 | | | |
| 7 | | | |
| 8 | | | |
