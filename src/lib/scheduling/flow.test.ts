// End-to-end test of the Phase 1 flow against a real (throwaway) SQLite database:
// seed → find options → send to candidate (holds) → candidate books →
// calendar events + emails + .ics → holds expire → "none of these work".
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import { seed } from "../../../prisma/seed";
import { bookOption, candidateNeedsNewTimes, computeOptions, createAndSendRequest, getRequestByToken, parseOptions, releaseExpiredHolds } from "./service";

const log = (...a: unknown[]) => console.log("   ", ...a);

async function stageByName(name: string) {
  return db.interviewStage.findFirstOrThrow({ where: { name }, include: { plan: true } });
}
async function candidateByName(name: string) {
  return db.candidate.findFirstOrThrow({ where: { name } });
}

beforeAll(async () => {
  await seed(db, () => {});
});
afterAll(async () => {
  await db.$disconnect();
});

describe("Phase 1 flow (database + mock calendars)", () => {
  it("finds options for a 3-session onsite loop and books one end to end", async () => {
    const ananya = await candidateByName("Ananya Rao"); // Hyderabad
    const onsite = await stageByName("Onsite loop");

    const { result } = await computeOptions({ candidateId: ananya.id, stageId: onsite.id, days: 14 });
    log(`found ${result.options.length} options (${result.totalFeasible} feasible start times)`);
    expect(result.options.length).toBeGreaterThan(0);
    for (const o of result.options) {
      expect(o.sessions.map((s) => s.sessionName)).toEqual(["Coding", "System design", "Hiring manager chat"]);
    }

    const sent = await createAndSendRequest({
      candidateId: ananya.id,
      stageId: onsite.id,
      starts: result.options.map((o) => o.start.toISOString()),
      actor: "test@loopt.dev",
    });
    log(`sent ${sent.sent} options; request status = ${sent.request.status}`);
    expect(sent.request.status).toBe("held");

    const holds = await db.slotHold.count({ where: { requestId: sent.request.id, status: "active" } });
    log(`placed ${holds} tentative holds`);
    expect(holds).toBeGreaterThanOrEqual(sent.sent * 3);

    const invite = await db.message.findFirstOrThrow({ where: { requestId: sent.request.id } });
    expect(invite.toEmail).toBe(ananya.email);
    expect(invite.body).toContain(`/c/${sent.request.token}`);

    // Candidate opens the link and picks option #2 (or #1 if only one)
    const options = parseOptions(sent.request.optionsJson);
    const pick = options[Math.min(1, options.length - 1)];
    const booking = await bookOption({ token: sent.request.token, optionIndex: pick.index, candidateTimeZone: "Asia/Kolkata" });
    log(`booked ${booking.start.toISOString()} → ${booking.end.toISOString()}`);

    const after = await getRequestByToken(sent.request.token);
    expect(after!.status).toBe("booked");
    expect(after!.booking!.sessions).toHaveLength(3);
    for (const s of after!.booking!.sessions) {
      log(`  ${s.session.name}: ${s.interviewers.map((i) => `${i.interviewer.name}${i.role === "shadow" ? " (shadow)" : ""}`).join(", ")}`);
    }

    // Calendar events were created on the (mock) calendars
    const events = await db.busyBlock.count({ where: { bookingId: booking.id } });
    expect(events).toBeGreaterThanOrEqual(3);

    // Holds: the chosen option converted, all others released
    expect(await db.slotHold.count({ where: { requestId: sent.request.id, status: "active" } })).toBe(0);
    expect(await db.slotHold.count({ where: { requestId: sent.request.id, status: "converted" } })).toBeGreaterThanOrEqual(3);

    // Outbox: invite + candidate confirmation (with .ics) + one per interviewer
    const msgs = await db.message.findMany({ where: { requestId: sent.request.id }, orderBy: { createdAt: "asc" } });
    log(`outbox: ${msgs.map((m) => `"${m.subject}" → ${m.toEmail}`).join(" | ")}`);
    const confirmation = msgs.find((m) => m.subject.startsWith("Confirmed"));
    expect(confirmation?.icsContent).toContain("BEGIN:VCALENDAR");
    expect(confirmation?.icsContent?.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(msgs.filter((m) => m.subject.startsWith("Interview:")).length).toBeGreaterThanOrEqual(3);
    // The candidate's email shows times in India time
    expect(confirmation!.body).toContain("India");

    // Booking twice (double-click) doesn't create a second booking
    const again = await bookOption({ token: sent.request.token, optionIndex: pick.index });
    expect(again.id).toBe(booking.id);
  });

  it("never exposes interviewers' private event titles in candidate-facing data", async () => {
    const req = await db.scheduleRequest.findFirstOrThrow({ where: { status: "booked" } });
    const titles = (await db.busyBlock.findMany({ where: { kind: "meeting" }, select: { title: true }, distinct: ["title"] })).map((b) => b.title);
    const candidateMsgs = await db.message.findMany({ where: { requestId: req.id, toEmail: { endsWith: "@example.com" } } });
    const candidateFacing = [req.optionsJson ?? "", ...candidateMsgs.map((m) => m.body + (m.icsContent ?? ""))].join("\n");
    for (const t of titles) expect(candidateFacing).not.toContain(t);
  });

  it("holds block those times for other candidates", async () => {
    const michael = await candidateByName("Michael Torres");
    const screen = await stageByName("Phone screen");
    const first = await computeOptions({ candidateId: michael.id, stageId: screen.id, days: 7 });
    const sent = await createAndSendRequest({ candidateId: michael.id, stageId: screen.id, starts: first.result.options.map((o) => o.start.toISOString()), actor: "test" });
    const held = await db.slotHold.findMany({ where: { requestId: sent.request.id } });

    const sophie = await candidateByName("Sophie Laurent");
    const second = await computeOptions({ candidateId: sophie.id, stageId: screen.id, days: 7 });
    for (const o of second.result.options) {
      for (const s of o.sessions) {
        for (const h of held.filter((h) => s.interviewerIds.includes(h.interviewerId))) {
          const overlap = s.start < h.end && h.start < s.end;
          expect(overlap).toBe(false);
        }
      }
    }
    log(`Michael holds ${held.length} slots; Sophie's ${second.result.options.length} options avoid all of them`);
  });

  it("expired holds are released and the request goes to needs attention", async () => {
    const req = await db.scheduleRequest.findFirstOrThrow({ where: { status: "held" } });
    const later = new Date(req.expiresAt!.getTime() + 60_000);
    const n = await releaseExpiredHolds(later);
    expect(n).toBeGreaterThanOrEqual(1);
    const after = await db.scheduleRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(after.status).toBe("needs_attention");
    expect(after.attentionReason).toMatch(/expired/i);
    expect(await db.slotHold.count({ where: { requestId: req.id, status: "active" } })).toBe(0);
    await expect(bookOption({ token: req.token, optionIndex: 0 })).rejects.toThrow(/no longer available/);
    log(`after expiry: status=${after.status}, reason="${after.attentionReason}"`);
  });

  it('"None of these work" sends the request to the coordinator with the candidate\'s note', async () => {
    const wei = await candidateByName("Wei Zhang");
    const panel = await stageByName("Leadership panel");
    const found = await computeOptions({ candidateId: wei.id, stageId: panel.id, days: 14 });
    log(`leadership panel (3 interviewers at once) options for Wei: ${found.result.options.length}`);
    expect(found.result.options.length).toBeGreaterThan(0);
    expect(found.result.options[0].sessions[0].interviewerIds).toHaveLength(3);

    const sent = await createAndSendRequest({ candidateId: wei.id, stageId: panel.id, starts: found.result.options.map((o) => o.start.toISOString()), actor: "test" });
    await candidateNeedsNewTimes({ token: sent.request.token, reason: "none_work", note: "I'm free Tuesday after 3pm my time" });
    const after = await db.scheduleRequest.findUniqueOrThrow({ where: { id: sent.request.id } });
    expect(after.status).toBe("needs_attention");
    expect(after.candidateNote).toBe("I'm free Tuesday after 3pm my time");
    const alert = await db.message.findFirstOrThrow({ where: { requestId: sent.request.id, subject: { startsWith: "Needs attention" } } });
    expect(alert.body).toContain("Tuesday after 3pm");
    log(`coordinator alert: "${alert.subject}"`);
  });
});
