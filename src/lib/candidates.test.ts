// Candidate review: only approved candidates (for a specific stage) can be scheduled.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { seed } from "../../prisma/seed";
import { approveCandidate, declineCandidate, decideReview, reopenCandidate, requestHiringManagerReview, reviewRows } from "./candidates";
import { candidateNeedsNewTimes, computeOptions, createAndSendRequest } from "./scheduling/service";

const log = (...a: unknown[]) => console.log("   ", ...a);
const cand = (name: string) => db.candidate.findFirstOrThrow({ where: { name } });
const stage = (name: string) => db.interviewStage.findFirstOrThrow({ where: { name } });

async function send(name: string, stageName: string) {
  const c = await cand(name);
  const s = await stage(stageName);
  const { result } = await computeOptions({ candidateId: c.id, stageId: s.id, days: 14 });
  return createAndSendRequest({ candidateId: c.id, stageId: s.id, starts: result.options.map((o) => o.start.toISOString()), actor: "test" });
}

beforeAll(async () => {
  await seed(db, () => {});
});
afterAll(async () => {
  await db.$disconnect();
});

describe("candidate review (who can be scheduled)", () => {
  it("shows everyone on the job, but only approved candidates are schedulable", async () => {
    const rows = await reviewRows();
    const by = (st: string) => rows.filter((r) => r.status === st).map((r) => r.name).sort();
    expect(by("approved")).toEqual(["Ananya Rao", "Michael Torres", "Wei Zhang"]);
    expect(by("applied")).toEqual(["Daniel Okafor", "Fatima Khan", "Lena Fischer", "Sophie Laurent"]);
    expect(by("not_moving_forward")).toEqual(["Carlos Mendes"]);
    expect(rows[0].status).toBe("applied"); // waiting for review listed first
    log(`approved: ${by("approved").join(", ")} · waiting: ${by("applied").join(", ")} · not moving forward: ${by("not_moving_forward").join(", ")}`);
  });

  it("refuses to send times to a candidate nobody approved", async () => {
    await expect(send("Sophie Laurent", "Phone screen")).rejects.toThrow("Sophie Laurent isn't approved to interview yet");
    log('Sophie (waiting for review) → "isn\'t approved to interview yet"');
  });

  it("refuses a stage the candidate wasn't approved for", async () => {
    await expect(send("Michael Torres", "Onsite loop")).rejects.toThrow(/approved for a different stage, not the Onsite loop/);
  });

  it("after approval the candidate can be scheduled, but never twice for the same interview", async () => {
    const sophie = await cand("Sophie Laurent");
    await approveCandidate({ candidateId: sophie.id, stageId: (await stage("Phone screen")).id, decidedBy: "Kay (Coordinator)", actor: "test" });
    const sent = await send("Sophie Laurent", "Phone screen");
    expect(sent.request.status).toBe("held");
    await expect(send("Sophie Laurent", "Phone screen")).rejects.toThrow(/already has a Phone screen request \(held\)/);
    log(`Sophie approved → ${sent.sent} options sent · second send blocked`);
  });

  it("can't approve a candidate for another job's stage", async () => {
    const fatima = await cand("Fatima Khan"); // EM job
    await expect(approveCandidate({ candidateId: fatima.id, stageId: (await stage("Onsite loop")).id, decidedBy: "x", actor: "test" })).rejects.toThrow(/isn't part of this candidate's job/);
  });

  it("hiring manager approves with one click from a private link; coordinator is told", async () => {
    const daniel = await cand("Daniel Okafor");
    const { token, managerName } = await requestHiringManagerReview({ candidateId: daniel.id, actor: "test", askedByName: "Kay" });
    expect(managerName).toBe("Sarah Chen");
    const ask = await db.message.findFirstOrThrow({ where: { toEmail: "sarah.chen@acme.test", subject: { contains: "Daniel Okafor" } } });
    expect(ask.body).toContain(`/review/${token}`);

    const onsite = await stage("Onsite loop");
    const r = await decideReview({ token, decision: "approve", stageId: onsite.id, note: "Strong resume, skip the phone screen" });
    expect(r.stageName).toBe("Onsite loop");
    const after = await db.candidate.findUniqueOrThrow({ where: { id: daniel.id } });
    expect(after).toMatchObject({ status: "approved", approvedStageId: onsite.id, decidedBy: "Sarah Chen (hiring manager)", decisionNote: "Strong resume, skip the phone screen" });
    const told = await db.message.findFirstOrThrow({ where: { toEmail: "coordinator@loopt.dev", subject: { contains: "approved Daniel Okafor" } } });
    expect(told.subject).toBe("Sarah Chen approved Daniel Okafor for Onsite loop");

    await expect(decideReview({ token, decision: "decline" })).rejects.toThrow(/Already decided by Sarah Chen/);
    log(`email → sarah.chen: "${ask.subject}" · decided → "${told.subject}" · reusing the link is refused`);
  });

  it("not moving forward withdraws held times so interviewers get them back", async () => {
    const sophie = await cand("Sophie Laurent");
    const req = await db.scheduleRequest.findFirstOrThrow({ where: { candidateId: sophie.id, status: "held" } });
    const heldBefore = await db.slotHold.count({ where: { requestId: req.id, status: "active" } });
    const r = await declineCandidate({ candidateId: sophie.id, decidedBy: "Kay (Coordinator)", actor: "test", note: "Accepted another offer" });
    expect(r.withdrawn).toBe(1);
    expect((await db.scheduleRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe("cancelled");
    expect(await db.slotHold.count({ where: { requestId: req.id, status: "active" } })).toBe(0);
    await expect(send("Sophie Laurent", "Phone screen")).rejects.toThrow(/isn't approved/);
    log(`Sophie not moving forward → request cancelled, ${heldBefore} held slots released`);
  });

  it("sending new times replaces a request that needed attention", async () => {
    const first = await send("Wei Zhang", "Leadership panel");
    await candidateNeedsNewTimes({ token: first.request.token, reason: "none_work", note: "Only Fridays" });
    const second = await send("Wei Zhang", "Leadership panel");
    const old = await db.scheduleRequest.findUniqueOrThrow({ where: { id: first.request.id } });
    expect(old.status).toBe("cancelled");
    expect(old.attentionReason).toBe("Replaced by new times.");
    expect(second.request.status).toBe("held");
    log("Wei: 'none of these work' request replaced automatically when new times were sent");
  });

  it("asks for a hiring manager only when the job has one, and reconsidering resets the review", async () => {
    const org = await db.organization.findFirstOrThrow();
    const job = await db.job.create({ data: { title: "Intern", organizationId: org.id, plan: { create: { stages: { create: [{ name: "Chat", order: 1 }] } } } } });
    const c = await db.candidate.create({ data: { name: "Test Person", email: "t@example.com", timeZone: "UTC", jobId: job.id } });
    await expect(requestHiringManagerReview({ candidateId: c.id, actor: "test", askedByName: "Kay" })).rejects.toThrow(/has no hiring manager yet/);

    const lena = await cand("Lena Fischer");
    const { token } = await requestHiringManagerReview({ candidateId: lena.id, actor: "test", askedByName: "Kay" });
    await decideReview({ token, decision: "decline" });
    await reopenCandidate({ candidateId: lena.id, actor: "test" });
    const back = await db.candidate.findUniqueOrThrow({ where: { id: lena.id } });
    expect(back).toMatchObject({ status: "applied", reviewToken: null, decidedBy: null });
  });
});
