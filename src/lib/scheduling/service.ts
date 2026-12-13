// Scheduling service: glues the database, the calendar provider and the pure
// availability engine together. Pages and server actions call these functions.
import { randomBytes } from "node:crypto";
import { DateTime } from "luxon";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { audit } from "../audit";
import { getCalendar } from "../calendar";
import { evaluateStart, findOptions, type EngineInterviewer, type EngineSession, type ScheduleOption } from "../availability";
import { buildIcs, type IcsEvent } from "../email/ics";
import { sendEmail } from "../email/outbox";
import { candidateConfirmationEmail, candidateInviteEmail, coordinatorAttentionEmail, interviewerInviteEmail } from "../email/templates";
import { isValidZone } from "../time";
import type { StoredOption } from "../types";

const DAY = 86_400_000;

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const candidateLink = (token: string) => `${appUrl()}/c/${token}`;

export class SchedulingError extends Error {}

// ── Loading data for the engine ─────────────────────────────────────────────

/**
 * Everyone's busy time (calendar + other candidates' holds) and their existing
 * interviews, in the shape the engine expects.
 * `excludeRequestId` ignores that request's own holds (used when booking it).
 */
export async function loadEngineInterviewers(from: Date, to: Date, opts: { excludeRequestId?: string; onlyIds?: string[] } = {}) {
  const now = new Date();
  const rows = await db.interviewer.findMany({
    // People without a calendar Loopt can see are never auto-scheduled:
    // we can't know if they're free, so we don't guess.
    where: { active: true, calendarProvider: { not: "none" }, ...(opts.onlyIds ? { id: { in: opts.onlyIds } } : {}) },
    include: { skills: true },
  });
  const ids = rows.map((r) => r.id);
  const busy = await getCalendar().getFreeBusy(ids, from, to);

  const holds = await db.slotHold.findMany({
    where: {
      interviewerId: { in: ids },
      status: "active",
      expiresAt: { gt: now },
      start: { lt: to },
      end: { gt: from },
      ...(opts.excludeRequestId ? { requestId: { not: opts.excludeRequestId } } : {}),
    },
    select: { interviewerId: true, start: true, end: true },
  });

  // Interviews count toward load limits. Look a week either side so weekly
  // counts are right at the edges of the search window.
  const loadFrom = new Date(from.getTime() - 8 * DAY);
  const loadTo = new Date(to.getTime() + 8 * DAY);
  const interviewLoad = await interviewStarts(ids, loadFrom, loadTo);

  const people: EngineInterviewer[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    timeZone: r.timeZone,
    workStart: r.workStart,
    workEnd: r.workEnd,
    workDays: r.workDays.split(",").map(Number),
    maxPerDay: r.maxInterviewsPerDay,
    maxPerWeek: r.maxInterviewsPerWeek,
    active: r.active,
    skills: r.skills.map((s) => ({ tag: s.tag, level: s.level as "qualified" | "training" })),
    busy: [...(busy.get(r.id) ?? []), ...holds.filter((h) => h.interviewerId === r.id)],
    interviews: interviewLoad.get(r.id) ?? [],
  }));
  return { people, rows };
}

/** Start times of interviews per interviewer: ones Loopt booked + pre-existing ones on the (mock) calendar. */
export async function interviewStarts(interviewerIds: string[], from: Date, to: Date) {
  const map = new Map<string, Date[]>(interviewerIds.map((id) => [id, []]));
  const booked = await db.bookingInterviewer.findMany({
    where: {
      interviewerId: { in: interviewerIds },
      bookingSession: { start: { gte: from, lt: to }, booking: { request: { status: { in: ["booked", "completed"] } } } },
    },
    select: { interviewerId: true, bookingSession: { select: { start: true } } },
  });
  for (const b of booked) map.get(b.interviewerId)?.push(b.bookingSession.start);
  const external = await db.busyBlock.findMany({
    where: { interviewerId: { in: interviewerIds }, kind: "interview", bookingId: null, start: { gte: from, lt: to } },
    select: { interviewerId: true, start: true },
  });
  for (const e of external) map.get(e.interviewerId)?.push(e.start);
  return map;
}

async function stageWithSessions(stageId: string) {
  const stage = await db.interviewStage.findUnique({
    where: { id: stageId },
    include: { sessions: { orderBy: { order: "asc" } }, plan: { include: { job: true } } },
  });
  if (!stage) throw new SchedulingError("That interview stage doesn't exist.");
  return stage;
}

function toEngineSessions(sessions: Prisma.InterviewSessionGetPayload<object>[]): EngineSession[] {
  return sessions.map((s) => ({
    id: s.id,
    name: s.name,
    durationMin: s.durationMin,
    requiredSkill: s.requiredSkill,
    interviewerCount: s.interviewerCount,
    bufferBeforeMin: s.bufferBeforeMin,
    bufferAfterMin: s.bufferAfterMin,
    order: s.order,
  }));
}

/** Default search window: from tomorrow (24h notice) for `days` days. */
export function defaultWindow(days = 14, now = new Date()) {
  const start = new Date(now.getTime() + DAY);
  return { start, end: new Date(start.getTime() + days * DAY) };
}

// ── Finding options ─────────────────────────────────────────────────────────

export async function computeOptions(params: { candidateId: string; stageId: string; days?: number; maxOptions?: number; now?: Date }) {
  const candidate = await db.candidate.findUnique({ where: { id: params.candidateId }, include: { job: true } });
  if (!candidate) throw new SchedulingError("Candidate not found.");
  const stage = await stageWithSessions(params.stageId);
  const win = defaultWindow(params.days ?? 14, params.now);
  const { people, rows } = await loadEngineInterviewers(win.start, win.end);
  const result = findOptions({
    sessions: toEngineSessions(stage.sessions),
    interviewers: people,
    searchStart: win.start,
    searchEnd: win.end,
    maxOptions: params.maxOptions ?? 8,
    candidateTimeZone: candidate.timeZone,
  });
  const names = Object.fromEntries(rows.map((r) => [r.id, { name: r.name, title: r.title, timeZone: r.timeZone }]));
  return { candidate, stage, result, names, window: win };
}

function toStored(o: ScheduleOption, index: number): StoredOption {
  return {
    index,
    start: o.start.toISOString(),
    end: o.end.toISOString(),
    candidateFriendly: o.candidateFriendly,
    sessions: o.sessions.map((s) => ({ ...s, start: s.start.toISOString(), end: s.end.toISOString() })),
  };
}

export function parseOptions(json: string | null | undefined): StoredOption[] {
  if (!json) return [];
  try {
    return JSON.parse(json) as StoredOption[];
  } catch {
    return [];
  }
}

// ── Sending options to the candidate (and placing holds) ────────────────────

export async function createAndSendRequest(params: { candidateId: string; stageId: string; starts: string[]; actor: string; createdById?: string }) {
  if (params.starts.length === 0) throw new SchedulingError("Pick at least one time to send.");
  const candidate = await db.candidate.findUnique({ where: { id: params.candidateId }, include: { job: true } });
  if (!candidate) throw new SchedulingError("Candidate not found.");
  const stage = await stageWithSessions(params.stageId);
  if (stage.plan.jobId !== candidate.jobId) throw new SchedulingError("That stage belongs to a different job than this candidate.");
  // Only candidates a recruiter or hiring manager approved, for this stage.
  if (candidate.status !== "approved") throw new SchedulingError(`${candidate.name} isn't approved to interview yet. Approve them on the job page first.`);
  if (candidate.approvedStageId !== stage.id) throw new SchedulingError(`${candidate.name} is approved for a different stage, not the ${stage.name}. Change the approval on the job page first.`);
  // Never two live requests for the same interview.
  const open = await db.scheduleRequest.findFirst({
    where: { candidateId: candidate.id, stageId: stage.id, status: { in: ["draft", "sent", "held", "booked", "reschedule_requested"] } },
  });
  if (open) throw new SchedulingError(`${candidate.name} already has a ${stage.name} request (${open.status}). Open it instead of sending another.`);
  const org = await db.organization.findFirstOrThrow();

  // Re-check every chosen time right now: calendars may have changed since the
  // coordinator looked at the list.
  const starts = params.starts.map((s) => new Date(s)).sort((a, b) => a.getTime() - b.getTime());
  const from = new Date(starts[0].getTime() - DAY);
  const to = new Date(starts.at(-1)!.getTime() + DAY);
  const { people } = await loadEngineInterviewers(from, to);
  const sessions = toEngineSessions(stage.sessions);
  const options: StoredOption[] = [];
  for (const s of starts) {
    const opt = evaluateStart(s, { sessions, interviewers: people, candidateTimeZone: candidate.timeZone });
    if (opt) options.push(toStored(opt, options.length));
  }
  if (options.length === 0) throw new SchedulingError("None of those times are free anymore. Please search again.");

  const expiresAt = new Date(Date.now() + org.holdHours * 3_600_000);
  const request = await db.scheduleRequest.create({
    data: {
      candidateId: candidate.id,
      stageId: stage.id,
      status: org.holdHours > 0 ? "held" : "sent",
      token: randomBytes(24).toString("base64url"),
      expiresAt,
      optionsJson: JSON.stringify(options),
      createdById: params.createdById,
      sentAt: new Date(),
    },
  });

  if (org.holdHours > 0) {
    const holds: Prisma.SlotHoldCreateManyInput[] = [];
    for (const o of options) {
      for (const s of o.sessions) {
        for (const iid of [...s.interviewerIds, ...s.shadowIds]) {
          holds.push({ requestId: request.id, interviewerId: iid, optionIndex: o.index, start: new Date(s.start), end: new Date(s.end), expiresAt });
        }
      }
    }
    await db.slotHold.createMany({ data: holds });
  }

  const mail = candidateInviteEmail({
    candidateName: candidate.name,
    jobTitle: candidate.job.title,
    stageName: stage.name,
    link: candidateLink(request.token),
    optionCount: options.length,
    expiresAt,
    zone: candidate.timeZone,
  });
  await sendEmail({ requestId: request.id, toEmail: candidate.email, toName: candidate.name, ...mail });
  await audit(params.actor, "request.sent", "ScheduleRequest", request.id, {
    options: options.length,
    dropped: params.starts.length - options.length,
    holdsUntil: expiresAt.toISOString(),
  });
  // An older request for this interview that was waiting on the coordinator
  // ("none of these work", expired) is now replaced: take it off the dashboard.
  await db.scheduleRequest.updateMany({
    where: { candidateId: candidate.id, stageId: stage.id, status: "needs_attention", id: { not: request.id } },
    data: { status: "cancelled", attentionReason: "Replaced by new times." },
  });
  return { request, sent: options.length, dropped: params.starts.length - options.length };
}

// ── Hold expiry ─────────────────────────────────────────────────────────────

/** Releases holds that ran out. Cheap; called whenever a relevant page loads. */
export async function releaseExpiredHolds(now = new Date()) {
  const expired = await db.scheduleRequest.findMany({
    where: { status: { in: ["held", "sent"] }, expiresAt: { lt: now } },
    include: { candidate: true },
  });
  for (const r of expired) {
    await db.$transaction([
      db.slotHold.updateMany({ where: { requestId: r.id, status: "active" }, data: { status: "released" } }),
      db.scheduleRequest.update({
        where: { id: r.id },
        data: { status: "needs_attention", attentionReason: `Times expired before ${r.candidate.name} picked one. Send new times.` },
      }),
    ]);
    await audit("system", "holds.expired", "ScheduleRequest", r.id);
  }
  // Tidy individual holds that expired on requests in other states.
  await db.slotHold.updateMany({ where: { status: "active", expiresAt: { lt: now } }, data: { status: "released" } });
  return expired.length;
}

// ── Candidate actions ───────────────────────────────────────────────────────

export async function getRequestByToken(token: string) {
  return db.scheduleRequest.findUnique({
    where: { token },
    include: {
      candidate: { include: { job: true } },
      stage: { include: { sessions: { orderBy: { order: "asc" } } } },
      booking: { include: { sessions: { include: { session: true, interviewers: { include: { interviewer: true } } }, orderBy: { start: "asc" } } } },
    },
  });
}

export async function bookOption(params: { token: string; optionIndex: number; candidateTimeZone?: string }) {
  await releaseExpiredHolds();
  const req = await getRequestByToken(params.token);
  if (!req) throw new SchedulingError("This link isn't valid.");
  if (req.booking) return req.booking; // already booked (e.g. double click)
  if (!["held", "sent"].includes(req.status)) throw new SchedulingError("These times are no longer available. Please ask for new times.");
  const option = parseOptions(req.optionsJson).find((o) => o.index === params.optionIndex);
  if (!option) throw new SchedulingError("That option doesn't exist.");

  if (isValidZone(params.candidateTimeZone) && params.candidateTimeZone !== req.candidate.timeZone) {
    await db.candidate.update({ where: { id: req.candidateId }, data: { timeZone: params.candidateTimeZone } });
    req.candidate.timeZone = params.candidateTimeZone;
  }

  // Final safety check: is everyone still free? First try the same people we
  // offered; if one of them got busy, let the engine pick a qualified substitute.
  const start = new Date(option.start);
  const from = new Date(start.getTime() - DAY);
  const to = new Date(new Date(option.end).getTime() + DAY);
  const sessions = toEngineSessions(req.stage.sessions);
  const sameIds = [...new Set(option.sessions.flatMap((s) => [...s.interviewerIds, ...s.shadowIds]))];
  let final = evaluateStart(start, { sessions, interviewers: (await loadEngineInterviewers(from, to, { excludeRequestId: req.id, onlyIds: sameIds })).people });
  if (!final) {
    final = evaluateStart(start, { sessions, interviewers: (await loadEngineInterviewers(from, to, { excludeRequestId: req.id })).people });
  }
  if (!final) throw new SchedulingError("Sorry — that time was just taken. Please pick another one.");

  const interviewers = await db.interviewer.findMany({ where: { id: { in: final.sessions.flatMap((s) => [...s.interviewerIds, ...s.shadowIds]) } } });
  const byId = new Map(interviewers.map((i) => [i.id, i]));
  const sessionById = new Map(req.stage.sessions.map((s) => [s.id, s]));

  // Create the booking first so calendar events can point to it.
  const booking = await db.booking.create({
    data: { requestId: req.id, start: final.start, end: final.end, icsContent: "" },
  });

  // Create calendar events (one per interviewer per session) and record them.
  const calendar = getCalendar();
  let videoLink: string | undefined;
  for (const s of final.sessions) {
    const def = sessionById.get(s.sessionId)!;
    const bs = await db.bookingSession.create({ data: { bookingId: booking.id, sessionId: s.sessionId, start: s.start, end: s.end } });
    const roles = [...s.interviewerIds.map((id) => ({ id, role: "interviewer" })), ...s.shadowIds.map((id) => ({ id, role: "shadow" }))];
    for (const { id, role } of roles) {
      const iv = byId.get(id)!;
      const ev = await calendar.createEvent({
        interviewerId: id,
        title: `Interview: ${req.candidate.name} — ${def.name}`,
        description: `${req.candidate.job.title} · ${req.stage.name}${role === "shadow" ? " (shadowing)" : ""}`,
        start: s.start,
        end: s.end,
        attendees: [{ email: iv.email, name: iv.name }, { email: req.candidate.email, name: req.candidate.name }],
        withVideo: def.mode === "video" && !videoLink,
        bookingId: booking.id,
      });
      videoLink ??= ev.videoLink;
      await db.bookingInterviewer.create({ data: { bookingSessionId: bs.id, interviewerId: id, role, calendarEventId: ev.eventId, provider: calendar.name } });
    }
  }

  const candidateEvents: IcsEvent[] = final.sessions.map((s) => ({
    uid: `${booking.id}-${s.sessionId}@loopt.dev`,
    start: s.start,
    end: s.end,
    summary: `${sessionById.get(s.sessionId)!.name} — ${req.candidate.job.title} interview`,
    description: `With ${s.interviewerIds.map((id) => byId.get(id)!.name).join(", ")}${videoLink ? `\nJoin: ${videoLink}` : ""}`,
    location: videoLink ?? sessionById.get(s.sessionId)!.room ?? undefined,
    attendees: [{ email: req.candidate.email, name: req.candidate.name }],
  }));
  const ics = buildIcs(candidateEvents);

  await db.$transaction([
    db.booking.update({ where: { id: booking.id }, data: { icsContent: ics, videoLink } }),
    db.slotHold.updateMany({ where: { requestId: req.id, optionIndex: option.index, status: "active" }, data: { status: "converted" } }),
    db.slotHold.updateMany({ where: { requestId: req.id, status: "active" }, data: { status: "released" } }),
    db.scheduleRequest.update({ where: { id: req.id }, data: { status: "booked", attentionReason: null } }),
  ]);

  // Emails: candidate confirmation + one invite per interviewer.
  const zone = req.candidate.timeZone;
  const cMail = candidateConfirmationEmail({
    candidateName: req.candidate.name,
    jobTitle: req.candidate.job.title,
    stageName: req.stage.name,
    zone,
    videoLink,
    link: candidateLink(req.token),
    sessions: final.sessions.map((s) => ({ name: sessionById.get(s.sessionId)!.name, start: s.start, end: s.end, people: s.interviewerIds.map((id) => byId.get(id)!.name) })),
  });
  await sendEmail({ requestId: req.id, toEmail: req.candidate.email, toName: req.candidate.name, ...cMail, icsContent: ics });

  for (const iv of interviewers) {
    const mine = final.sessions
      .filter((s) => s.interviewerIds.includes(iv.id) || s.shadowIds.includes(iv.id))
      .map((s) => ({ name: sessionById.get(s.sessionId)!.name, start: s.start, end: s.end, role: s.shadowIds.includes(iv.id) ? "shadow" : "interviewer" }));
    const mail = interviewerInviteEmail({ interviewerName: iv.name, candidateName: req.candidate.name, jobTitle: req.candidate.job.title, sessions: mine, zone: iv.timeZone, videoLink });
    const ivIcs = buildIcs(
      mine.map((s) => ({
        uid: `${booking.id}-${iv.id}-${s.start.getTime()}@loopt.dev`,
        start: s.start,
        end: s.end,
        summary: `Interview: ${req.candidate.name} — ${s.name}`,
        description: `${req.candidate.job.title}${videoLink ? `\nJoin: ${videoLink}` : ""}`,
        location: videoLink,
        attendees: [{ email: iv.email, name: iv.name }],
      })),
    );
    await sendEmail({ requestId: req.id, toEmail: iv.email, toName: iv.name, ...mail, icsContent: ivIcs });
  }

  await audit("candidate", "request.booked", "ScheduleRequest", req.id, {
    start: final.start.toISOString(),
    interviewers: final.sessions.map((s) => ({ session: s.sessionName, ids: s.interviewerIds, shadows: s.shadowIds })),
  });
  return booking;
}

/** "None of these work" or "these times expired, ask for new times". */
export async function candidateNeedsNewTimes(params: { token: string; note?: string; reason: "none_work" | "expired" }) {
  const req = await getRequestByToken(params.token);
  if (!req) throw new SchedulingError("This link isn't valid.");
  if (req.status === "booked") throw new SchedulingError("This interview is already booked.");
  const note = params.note?.trim().slice(0, 2000) || null;
  const reason =
    params.reason === "none_work"
      ? `${req.candidate.name} says none of the offered times work.`
      : `${req.candidate.name}'s times expired and they asked for new ones.`;
  await db.$transaction([
    db.slotHold.updateMany({ where: { requestId: req.id, status: "active" }, data: { status: "released" } }),
    db.scheduleRequest.update({ where: { id: req.id }, data: { status: "needs_attention", attentionReason: reason, candidateNote: note } }),
  ]);
  const coordinator = await db.user.findFirst({ where: { role: "coordinator" } });
  if (coordinator) {
    const mail = coordinatorAttentionEmail({ candidateName: req.candidate.name, reason, note, link: `${appUrl()}/requests/${req.id}` });
    await sendEmail({ requestId: req.id, toEmail: coordinator.email, toName: coordinator.name, ...mail });
  }
  await audit("candidate", params.reason === "none_work" ? "request.none_work" : "request.asked_new_times", "ScheduleRequest", req.id, note ?? undefined);
}

export async function cancelRequest(requestId: string, actor: string) {
  const req = await db.scheduleRequest.findUnique({ where: { id: requestId }, include: { booking: { include: { sessions: { include: { interviewers: true } } } } } });
  if (!req) throw new SchedulingError("Request not found.");
  if (req.booking) {
    const cal = getCalendar();
    for (const s of req.booking.sessions) for (const i of s.interviewers) if (i.calendarEventId) await cal.deleteEvent(i.interviewerId, i.calendarEventId);
  }
  await db.$transaction([
    db.slotHold.updateMany({ where: { requestId, status: "active" }, data: { status: "released" } }),
    db.scheduleRequest.update({ where: { id: requestId }, data: { status: "cancelled" } }),
  ]);
  await audit(actor, "request.cancelled", "ScheduleRequest", requestId);
}

// ── Load for the Interviewers page ──────────────────────────────────────────

export async function weeklyLoad(now = new Date()) {
  const rows = await db.interviewer.findMany({ include: { skills: true }, orderBy: { name: "asc" } });
  const starts = await interviewStarts(
    rows.map((r) => r.id),
    new Date(now.getTime() - 8 * DAY),
    new Date(now.getTime() + 8 * DAY),
  );
  return rows.map((r) => {
    const week = DateTime.fromJSDate(now, { zone: r.timeZone }).toFormat("kkkk-WW");
    const thisWeek = (starts.get(r.id) ?? []).filter((d) => DateTime.fromJSDate(d, { zone: r.timeZone }).toFormat("kkkk-WW") === week).length;
    return { ...r, thisWeek };
  });
}
