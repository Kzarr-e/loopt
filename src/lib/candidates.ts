// Candidate review: who is allowed to be scheduled.
//
// Everyone who applied shows on the job. A recruiter (or the hiring manager,
// through a private one-click link) approves a candidate for a specific
// interview stage. Only approved candidates appear in New request, and the
// scheduling service refuses anyone else — so nobody gets an interview by
// accident. These are human decisions: Loopt never judges or ranks candidates.
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { audit } from "./audit";
import { sendEmail } from "./email/outbox";
import { coordinatorDecisionEmail, hiringManagerReviewEmail } from "./email/templates";
import { appUrl, SchedulingError } from "./scheduling/service";

export const CANDIDATE_STATUSES = ["applied", "approved", "not_moving_forward"] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

export const CANDIDATE_STATUS_LABEL: Record<CandidateStatus, string> = {
  applied: "Waiting for review",
  approved: "Approved to interview",
  not_moving_forward: "Not moving forward",
};

export const CANDIDATE_STATUS_STYLE: Record<CandidateStatus, string> = {
  applied: "bg-amber-50 text-amber-800 ring-amber-200",
  approved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  not_moving_forward: "bg-slate-100 text-slate-500 ring-slate-200",
};

/** Request statuses that mean "this stage is already in motion". */
export const OPEN_REQUEST_STATUSES = ["draft", "sent", "held", "booked", "reschedule_requested"];

export function reviewLink(token: string) {
  return `${appUrl()}/review/${token}`;
}

async function stageForJob(candidateId: string, stageId: string) {
  const candidate = await db.candidate.findUnique({ where: { id: candidateId }, include: { job: { include: { hiringManager: true } } } });
  if (!candidate) throw new SchedulingError("Candidate not found.");
  const stage = await db.interviewStage.findUnique({ where: { id: stageId }, include: { plan: true } });
  if (!stage || stage.plan.jobId !== candidate.jobId) throw new SchedulingError("That stage isn't part of this candidate's job.");
  return { candidate, stage };
}

/**
 * The stage a reviewer most likely means: the first stage for new applicants,
 * or the next stage once the approved one is booked/done.
 */
export async function suggestedStageId(candidateId: string) {
  const c = await db.candidate.findUniqueOrThrow({
    where: { id: candidateId },
    include: { job: { include: { plan: { include: { stages: { orderBy: { order: "asc" } } } } } }, requests: { select: { stageId: true, status: true } } },
  });
  const stages = c.job.plan?.stages ?? [];
  if (!stages.length) return null;
  const doneIds = new Set(c.requests.filter((r) => ["booked", "completed"].includes(r.status)).map((r) => r.stageId));
  return (stages.find((s) => !doneIds.has(s.id)) ?? stages[stages.length - 1]).id;
}

export async function approveCandidate(p: { candidateId: string; stageId: string; decidedBy: string; actor: string; note?: string | null }) {
  const { candidate, stage } = await stageForJob(p.candidateId, p.stageId);
  await db.candidate.update({
    where: { id: candidate.id },
    data: { status: "approved", approvedStageId: stage.id, decidedBy: p.decidedBy, decidedAt: new Date(), decisionNote: p.note?.trim() || null },
  });
  await audit(p.actor, "candidate.approved", "Candidate", candidate.id, { stage: stage.name, by: p.decidedBy, note: p.note || undefined });
  console.log(`[review] ${candidate.name} approved for ${stage.name} by ${p.decidedBy}`);
  return { candidate, stage };
}

/**
 * Not moving forward. Any times still waiting on the candidate are withdrawn
 * (holds released) so interviewers get their time back. A booked interview is
 * left alone — cancelling it emails the candidate, so the coordinator decides.
 */
export async function declineCandidate(p: { candidateId: string; decidedBy: string; actor: string; note?: string | null }) {
  const candidate = await db.candidate.findUnique({ where: { id: p.candidateId }, include: { requests: true } });
  if (!candidate) throw new SchedulingError("Candidate not found.");
  const pending = candidate.requests.filter((r) => ["draft", "sent", "held", "needs_attention"].includes(r.status));
  await db.$transaction([
    db.candidate.update({
      where: { id: candidate.id },
      data: { status: "not_moving_forward", approvedStageId: null, decidedBy: p.decidedBy, decidedAt: new Date(), decisionNote: p.note?.trim() || null },
    }),
    db.slotHold.updateMany({ where: { requestId: { in: pending.map((r) => r.id) }, status: "active" }, data: { status: "released" } }),
    db.scheduleRequest.updateMany({ where: { id: { in: pending.map((r) => r.id) } }, data: { status: "cancelled", attentionReason: "Candidate is not moving forward." } }),
  ]);
  await audit(p.actor, "candidate.not_moving_forward", "Candidate", candidate.id, { by: p.decidedBy, withdrawnRequests: pending.length, note: p.note || undefined });
  console.log(`[review] ${candidate.name} not moving forward (by ${p.decidedBy})${pending.length ? ` · withdrew ${pending.length} pending request(s)` : ""}`);
  const booked = candidate.requests.filter((r) => r.status === "booked");
  return { withdrawn: pending.length, stillBooked: booked.map((r) => r.id) };
}

export async function reopenCandidate(p: { candidateId: string; actor: string }) {
  await db.candidate.update({
    where: { id: p.candidateId },
    data: { status: "applied", approvedStageId: null, decidedBy: null, decidedAt: null, decisionNote: null, reviewToken: null, reviewRequestedAt: null, reviewerName: null },
  });
  await audit(p.actor, "candidate.reopened", "Candidate", p.candidateId);
}

/** Email the job's hiring manager a private link to approve with one click. */
export async function requestHiringManagerReview(p: { candidateId: string; actor: string; askedByName: string }) {
  const candidate = await db.candidate.findUnique({
    where: { id: p.candidateId },
    include: { job: { include: { hiringManager: true, plan: { include: { stages: { orderBy: { order: "asc" } } } } } } },
  });
  if (!candidate) throw new SchedulingError("Candidate not found.");
  const hm = candidate.job.hiringManager;
  if (!hm) throw new SchedulingError(`${candidate.job.title} has no hiring manager yet. Set one on the job first.`);
  if (candidate.status !== "applied") throw new SchedulingError(`${candidate.name} has already been decided.`);
  const token = candidate.reviewToken ?? randomBytes(18).toString("base64url");
  await db.candidate.update({ where: { id: candidate.id }, data: { reviewToken: token, reviewRequestedAt: new Date(), reviewerName: hm.name } });
  const mail = hiringManagerReviewEmail({
    managerName: hm.name,
    candidateName: candidate.name,
    jobTitle: candidate.job.title,
    candidateZone: candidate.timeZone,
    stageNames: candidate.job.plan?.stages.map((s) => s.name) ?? [],
    link: reviewLink(token),
    askedBy: p.askedByName,
  });
  await sendEmail({ toEmail: hm.email, toName: hm.name, ...mail });
  await audit(p.actor, "candidate.review_requested", "Candidate", candidate.id, { hiringManager: hm.email });
  return { token, managerName: hm.name };
}

export async function getReview(token: string) {
  if (!token || token.length < 10) return null;
  return db.candidate.findUnique({
    where: { reviewToken: token },
    include: { job: { include: { hiringManager: true, plan: { include: { stages: { orderBy: { order: "asc" }, include: { sessions: { orderBy: { order: "asc" } } } } } } } } },
  });
}

/** The hiring manager's one-click decision from their private link. */
export async function decideReview(p: { token: string; decision: "approve" | "decline"; stageId?: string; note?: string | null }) {
  const c = await getReview(p.token);
  if (!c) throw new SchedulingError("This link isn't valid.");
  if (c.status !== "applied") throw new SchedulingError(`Already decided${c.decidedBy ? ` by ${c.decidedBy}` : ""}.`);
  const hm = c.job.hiringManager;
  const by = `${hm?.name ?? "Hiring manager"} (hiring manager)`;
  let stageName: string | null = null;
  if (p.decision === "approve") {
    if (!p.stageId) throw new SchedulingError("Pick an interview stage.");
    stageName = (await approveCandidate({ candidateId: c.id, stageId: p.stageId, decidedBy: by, actor: hm?.email ?? "hiring-manager", note: p.note })).stage.name;
  } else {
    await declineCandidate({ candidateId: c.id, decidedBy: by, actor: hm?.email ?? "hiring-manager", note: p.note });
  }
  const coordinators = await db.user.findMany({ where: { role: "coordinator" } });
  for (const u of coordinators) {
    const mail = coordinatorDecisionEmail({
      managerName: hm?.name ?? "The hiring manager",
      candidateName: c.name,
      approved: p.decision === "approve",
      stageName,
      note: p.note,
      link: p.decision === "approve" ? `${appUrl()}/requests/new?candidateId=${c.id}` : `${appUrl()}/jobs/${c.jobId}`,
    });
    await sendEmail({ toEmail: u.email, toName: u.name, ...mail });
  }
  return { candidateName: c.name, stageName, decision: p.decision };
}

const STATUS_ORDER: Record<string, number> = { applied: 0, approved: 1, not_moving_forward: 2 };

/** Candidates with everything the review controls need, waiting-for-review first. */
export async function reviewRows(where: { jobId?: string; status?: string } = {}) {
  const rows = await db.candidate.findMany({
    where: { ...(where.jobId ? { jobId: where.jobId } : {}), ...(where.status ? { status: where.status } : {}) },
    include: {
      approvedStage: true,
      job: { include: { hiringManager: true, plan: { include: { stages: { orderBy: { order: "asc" } } } } } },
      requests: { orderBy: { updatedAt: "desc" }, select: { id: true, stageId: true, status: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return rows
    .map((c) => {
      const stages = c.job.plan?.stages ?? [];
      const doneIds = new Set(c.requests.filter((r) => ["booked", "completed"].includes(r.status)).map((r) => r.stageId));
      const suggested = (stages.find((s) => !doneIds.has(s.id)) ?? stages.at(-1))?.id ?? null;
      const openRequest =
        c.status === "approved" ? (c.requests.find((r) => r.stageId === c.approvedStageId && [...OPEN_REQUEST_STATUSES, "needs_attention"].includes(r.status)) ?? null) : null;
      const latest = c.requests[0] ?? null;
      return { ...c, stages: stages.map((s) => ({ id: s.id, name: s.name })), suggestedStageId: suggested, openRequest, latest };
    })
    .sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9));
}
