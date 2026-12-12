// Adding and editing interviewers.
//
// The goal is "type an email, done": Loopt looks the address up in the
// company calendar, fills in name / time zone / working hours by itself, and
// catches typos before they turn into a scheduling mistake.
import { DateTime } from "luxon";
import { db } from "./db";
import { audit } from "./audit";
import { buildWeekView } from "./availability/week";
import { interviewStarts } from "./scheduling/service";
import { getCalendar } from "./calendar";
import { MockCalendarProvider } from "./calendar/mock";
import { directoryFor } from "./calendar/mock-directory";
import type { CalendarLookup } from "./calendar/types";
import { isValidZone } from "./time";

// ── Small pure helpers (unit tested) ───────────────────────────────────────

const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const isEmail = (email: string) => EMAIL_RE.test(email.trim());

/** "arjun.mehta@acme.com" → "Arjun Mehta"; "j_wilson2@x.com" → "J Wilson". */
export function nameFromEmail(email: string) {
  const local = email.split("@")[0] ?? "";
  return local
    .replace(/\+.*$/, "")
    .split(/[._-]+/)
    .map((w) => w.replace(/\d+/g, ""))
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

/** Accepts commas, semicolons, new lines or spaces, and "Name <email>" (as pasted from Outlook/Gmail). */
export function parseEmailList(text: string) {
  const found = new Map<string, { email: string; name?: string }>();
  const invalid: string[] = [];
  const named = /([^<>,;\n]*)<([^<>]+)>/g;
  let rest = text;
  for (const m of text.matchAll(named)) {
    const email = normalizeEmail(m[2]);
    const name = m[1].trim().replace(/^["']|["']$/g, "").trim();
    if (isEmail(email)) found.set(email, { email, name: name || undefined });
    else invalid.push(m[2].trim());
    rest = rest.replace(m[0], " ");
  }
  for (const token of rest.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean)) {
    const email = normalizeEmail(token);
    if (isEmail(email)) {
      if (!found.has(email)) found.set(email, { email });
    } else invalid.push(token);
  }
  return { emails: [...found.values()], invalid };
}

function levenshtein(a: string, b: string) {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** "arjun.mheta@acme.test" → "arjun.mehta@acme.test" when it is a near miss of a known address. */
export function suggestEmail(email: string, known: string[]) {
  const e = normalizeEmail(email);
  let best: { email: string; d: number } | null = null;
  for (const k of known) {
    if (k === e) return null;
    const d = levenshtein(e, k);
    if (d <= 2 && (!best || d < best.d)) best = { email: k, d };
  }
  return best?.email ?? null;
}

export function normalizeTag(tag: string) {
  return tag
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9+#.-]/g, "")
    .slice(0, 40);
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export interface InterviewerInput {
  email: string;
  name: string;
  title?: string | null;
  timeZone: string;
  workStart: string;
  workEnd: string;
  workDays: number[];
  maxInterviewsPerDay: number;
  maxInterviewsPerWeek: number;
  skills: { tag: string; level: "qualified" | "training" }[];
}

/** Returns a list of plain-English problems (empty = valid). */
export function validateInterviewer(i: InterviewerInput) {
  const errors: string[] = [];
  if (!isEmail(i.email)) errors.push("Enter a valid email address.");
  if (!i.name.trim()) errors.push("Enter a name.");
  if (!isValidZone(i.timeZone)) errors.push("Pick a valid time zone.");
  if (!HHMM.test(i.workStart) || !HHMM.test(i.workEnd)) errors.push("Working hours must look like 09:00.");
  else if (toMin(i.workEnd) - toMin(i.workStart) < 60) errors.push("Working hours must end at least 1 hour after they start (same day).");
  if (i.workDays.length === 0) errors.push("Pick at least one working day.");
  if (!(i.maxInterviewsPerDay >= 1 && i.maxInterviewsPerDay <= 10)) errors.push("Interviews per day must be between 1 and 10.");
  if (!(i.maxInterviewsPerWeek >= 1 && i.maxInterviewsPerWeek <= 40)) errors.push("Interviews per week must be between 1 and 40.");
  else if (i.maxInterviewsPerWeek < i.maxInterviewsPerDay) errors.push("The weekly limit can't be lower than the daily limit.");
  return errors;
}

/** Reads the add/edit form. Skills arrive as repeated `skill` fields like "java:qualified". */
export function interviewerFromForm(f: FormData): InterviewerInput {
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const n = (k: string, def: number) => {
    const v = Number(f.get(k));
    return f.get(k) === null || f.get(k) === "" || !Number.isFinite(v) ? def : Math.round(v);
  };
  const skills = new Map<string, "qualified" | "training">();
  for (const raw of f.getAll("skill")) {
    const [tagRaw, level] = String(raw).split(":");
    const tag = normalizeTag(tagRaw ?? "");
    if (tag) skills.set(tag, level === "training" ? "training" : "qualified");
  }
  return {
    email: normalizeEmail(s("email")),
    name: s("name"),
    title: s("title") || null,
    timeZone: s("timeZone"),
    workStart: s("workStart"),
    workEnd: s("workEnd"),
    workDays: f
      .getAll("workDays")
      .map(Number)
      .filter((d) => d >= 1 && d <= 7)
      .sort(),
    maxInterviewsPerDay: n("maxInterviewsPerDay", 2),
    maxInterviewsPerWeek: n("maxInterviewsPerWeek", 5),
    skills: [...skills].map(([tag, level]) => ({ tag, level })),
  };
}

// ── Database-backed operations ─────────────────────────────────────────────

export class InterviewerError extends Error {
  constructor(public problems: string[]) {
    super(problems.join(" "));
  }
}

export interface EmailCheck {
  status: "invalid" | "exists" | "found" | "not_found";
  email: string;
  message: string;
  existing?: { id: string; name: string };
  suggestion?: string | null;
  /** Prefill values for the form (from the calendar when found, else org defaults). */
  defaults: { name: string; title: string; timeZone: string; workStart: string; workEnd: string; workDays: number[] };
}

/** Everything the "Add interviewer" form needs to know about an address. */
export async function checkEmail(rawEmail: string): Promise<EmailCheck> {
  const email = normalizeEmail(rawEmail);
  const org = await db.organization.findFirstOrThrow();
  const orgDefaults = { name: nameFromEmail(email), title: "", timeZone: org.timeZone, workStart: org.workStart, workEnd: org.workEnd, workDays: [1, 2, 3, 4, 5] };
  if (!isEmail(email)) return { status: "invalid", email, message: "Type a full email address.", defaults: orgDefaults };

  const existing = await db.interviewer.findUnique({ where: { email }, select: { id: true, name: true } });
  if (existing) return { status: "exists", email, existing, message: `${existing.name} is already an interviewer.`, defaults: orgDefaults };

  let lookup: CalendarLookup;
  try {
    lookup = await getCalendar().lookup(email);
  } catch (e) {
    lookup = { found: false, provider: getCalendar().name, message: e instanceof Error ? e.message : "Calendar lookup failed." };
  }
  if (lookup.found) {
    return {
      status: "found",
      email,
      message: lookup.message,
      defaults: {
        name: lookup.name ?? orgDefaults.name,
        title: lookup.title ?? "",
        timeZone: lookup.timeZone ?? orgDefaults.timeZone,
        workStart: lookup.workStart ?? orgDefaults.workStart,
        workEnd: lookup.workEnd ?? orgDefaults.workEnd,
        workDays: lookup.workDays ?? orgDefaults.workDays,
      },
    };
  }
  // Not found: maybe a typo of someone we know?
  const interviewerEmails = (await db.interviewer.findMany({ select: { email: true } })).map((r) => r.email);
  const known = [...interviewerEmails, ...(org.emailDomain && getCalendar().name === "mock" ? directoryFor(org.emailDomain).map((p) => p.email) : [])];
  return { status: "not_found", email, message: lookup.message, suggestion: suggestEmail(email, known), defaults: orgDefaults };
}

async function replaceSkills(interviewerId: string, skills: InterviewerInput["skills"]) {
  await db.interviewerSkill.deleteMany({ where: { interviewerId, tag: { notIn: skills.map((s) => s.tag) } } });
  for (const s of skills) {
    await db.interviewerSkill.upsert({
      where: { interviewerId_tag: { interviewerId, tag: s.tag } },
      update: { level: s.level },
      create: { interviewerId, tag: s.tag, level: s.level },
    });
  }
}

/**
 * Add one interviewer. The calendar is looked up again here (never trusting
 * the browser): if Loopt can't see their calendar they are saved with
 * calendarProvider "none" and are never auto-scheduled, so nobody gets booked
 * on top of a meeting Loopt couldn't see.
 */
export async function createInterviewer(input: InterviewerInput, actor: string) {
  const problems = validateInterviewer(input);
  if (problems.length) throw new InterviewerError(problems);
  if (await db.interviewer.findUnique({ where: { email: input.email } })) throw new InterviewerError([`${input.email} is already an interviewer.`]);

  const org = await db.organization.findFirstOrThrow();
  const calendar = getCalendar();
  let found = false;
  try {
    found = (await calendar.lookup(input.email)).found;
  } catch {
    found = false;
  }

  const iv = await db.interviewer.create({
    data: {
      email: input.email,
      name: input.name.trim(),
      title: input.title?.trim() || null,
      timeZone: input.timeZone,
      workStart: input.workStart,
      workEnd: input.workEnd,
      workDays: input.workDays.join(","),
      maxInterviewsPerDay: input.maxInterviewsPerDay,
      maxInterviewsPerWeek: input.maxInterviewsPerWeek,
      calendarProvider: found ? calendar.name : "none",
      organizationId: org.id,
      skills: { create: input.skills },
    },
  });

  let demoBlocks = 0;
  if (found && calendar instanceof MockCalendarProvider) {
    demoBlocks = await calendar.provisionDemoCalendar(iv.id, { ...input });
  }
  await audit(actor, "interviewer.created", "Interviewer", iv.id, { email: iv.email, calendar: iv.calendarProvider, skills: input.skills });
  console.log(`[interviewers] added ${iv.name} <${iv.email}> · calendar: ${found ? `${calendar.name} ✓` : "none (won't be auto-scheduled)"}${demoBlocks ? ` · ${demoBlocks} demo busy blocks` : ""}`);
  return { interviewer: iv, calendarFound: found };
}

export async function updateInterviewer(id: string, input: Omit<InterviewerInput, "email"> & { email?: string }, actor: string) {
  const current = await db.interviewer.findUniqueOrThrow({ where: { id } });
  const problems = validateInterviewer({ ...input, email: current.email });
  if (problems.length) throw new InterviewerError(problems);
  await db.interviewer.update({
    where: { id },
    data: {
      name: input.name.trim(),
      title: input.title?.trim() || null,
      timeZone: input.timeZone,
      workStart: input.workStart,
      workEnd: input.workEnd,
      workDays: input.workDays.join(","),
      maxInterviewsPerDay: input.maxInterviewsPerDay,
      maxInterviewsPerWeek: input.maxInterviewsPerWeek,
    },
  });
  await replaceSkills(id, input.skills);
  const { email: _email, ...detail } = input;
  void _email;
  await audit(actor, "interviewer.updated", "Interviewer", id, detail);
}

export async function setInterviewerActive(id: string, active: boolean, actor: string) {
  await db.interviewer.update({ where: { id }, data: { active } });
  await audit(actor, active ? "interviewer.activated" : "interviewer.deactivated", "Interviewer", id);
}

/**
 * Paste a list of emails → add everyone Loopt can find in the company
 * calendar, with their own time zone and hours. Anyone it can't find is
 * reported back (with a typo suggestion) instead of being guessed at.
 */
export async function bulkAddInterviewers(text: string, actor: string) {
  const { emails, invalid } = parseEmailList(text);
  const added: { id: string; name: string; email: string }[] = [];
  const skipped: { email: string; reason: string; suggestion?: string | null; existingId?: string }[] = invalid.map((t) => ({ email: t, reason: "Not an email address." }));
  for (const { email, name } of emails) {
    const check = await checkEmail(email);
    if (check.status === "exists") {
      skipped.push({ email, reason: "Already an interviewer.", existingId: check.existing?.id });
      continue;
    }
    if (check.status !== "found") {
      skipped.push({ email, reason: check.message, suggestion: check.suggestion });
      continue;
    }
    const d = check.defaults;
    const { interviewer } = await createInterviewer(
      { email, name: name || d.name, title: d.title || null, timeZone: d.timeZone, workStart: d.workStart, workEnd: d.workEnd, workDays: d.workDays, maxInterviewsPerDay: 2, maxInterviewsPerWeek: 5, skills: [] },
      actor,
    );
    added.push({ id: interviewer.id, name: interviewer.name, email });
  }
  return { added, skipped };
}

/** Every skill tag in use (on people or required by interview sessions), for one-click picking. */
export async function knownSkillTags() {
  const [a, b] = await Promise.all([
    db.interviewerSkill.findMany({ distinct: ["tag"], select: { tag: true } }),
    db.interviewSession.findMany({ where: { requiredSkill: { not: null } }, distinct: ["requiredSkill"], select: { requiredSkill: true } }),
  ]);
  return [...new Set([...a.map((x) => x.tag), ...b.map((x) => x.requiredSkill!)])].sort();
}

// ── One interviewer's week (for the availability view) ─────────────────────

/**
 * Gathers everything the week grid needs. Calendar time is shown only as
 * "Busy" — exactly what a real company calendar shares (free/busy) — while
 * Loopt's own interviews and holds are labelled, because Loopt made them.
 */
export async function loadInterviewerWeek(id: string, weekOf: Date, viewZone: string, now = new Date()) {
  const iv = await db.interviewer.findUniqueOrThrow({ where: { id }, include: { skills: { orderBy: { tag: "asc" } } } });
  const monday = DateTime.fromJSDate(weekOf, { zone: viewZone }).startOf("week");
  const from = monday.minus({ days: 1 }).toJSDate();
  const to = monday.plus({ days: 8 }).toJSDate();

  let busy: { start: Date; end: Date }[] = [];
  let calendarError: string | null = null;
  if (iv.calendarProvider !== "none") {
    try {
      busy = (await getCalendar().getFreeBusy([id], from, to)).get(id) ?? [];
    } catch (e) {
      calendarError = e instanceof Error ? e.message : "Couldn't read this calendar.";
    }
  }

  const [sessions, holds, external] = await Promise.all([
    db.bookingInterviewer.findMany({
      where: { interviewerId: id, bookingSession: { start: { lt: to }, end: { gt: from }, booking: { request: { status: { in: ["booked", "completed"] } } } } },
      include: { bookingSession: { include: { session: true, booking: { include: { request: { include: { candidate: true } } } } } } },
    }),
    db.slotHold.findMany({
      where: { interviewerId: id, status: "active", expiresAt: { gt: now }, start: { lt: to }, end: { gt: from } },
      include: { request: { include: { candidate: true } } },
    }),
    db.busyBlock.findMany({ where: { interviewerId: id, kind: "interview", bookingId: null, start: { lt: to }, end: { gt: from } }, select: { start: true } }),
  ]);

  const key = (s: Date, e: Date) => `${s.getTime()}-${e.getTime()}`;
  const looptKeys = new Set(sessions.map((b) => key(b.bookingSession.start, b.bookingSession.end)));
  const externalStarts = new Set(external.map((x) => x.start.getTime()));

  // Calendar time: other interviews keep their own block; everything else is
  // merged into plain "Busy" stretches, like a real free/busy feed.
  const calendar = busy.filter((b) => !looptKeys.has(key(b.start, b.end)));
  const otherInterviews = calendar.filter((b) => externalStarts.has(b.start.getTime()));
  const mergedBusy: { start: Date; end: Date }[] = [];
  for (const b of calendar.filter((x) => !externalStarts.has(x.start.getTime())).sort((a, z) => a.start.getTime() - z.start.getTime())) {
    const last = mergedBusy[mergedBusy.length - 1];
    if (last && b.start <= last.end) last.end = b.end > last.end ? b.end : last.end;
    else mergedBusy.push({ start: b.start, end: b.end });
  }

  const blocks = [
    ...mergedBusy.map((b) => ({ ...b, kind: "busy" as const, label: "Busy" })),
    ...otherInterviews.map((b) => ({ start: b.start, end: b.end, kind: "interview" as const, label: "Interview", sub: "booked outside Loopt" })),
    ...sessions.map((b) => ({
      start: b.bookingSession.start,
      end: b.bookingSession.end,
      kind: "loopt" as const,
      label: b.bookingSession.booking.request.candidate.name,
      sub: `${b.bookingSession.session.name}${b.role === "shadow" ? " · shadow" : ""}`,
      href: `/requests/${b.bookingSession.booking.requestId}`,
    })),
    ...holds.map((h) => ({
      start: h.start,
      end: h.end,
      kind: "hold" as const,
      label: `Held · ${h.request.candidate.name}`,
      sub: `until ${DateTime.fromJSDate(h.expiresAt, { zone: viewZone }).toFormat("ccc h:mm a")}`,
      href: `/requests/${h.requestId}`,
    })),
  ];

  const load = await interviewStarts([id], new Date(from.getTime() - 8 * 86_400_000), new Date(to.getTime() + 8 * 86_400_000));
  const starts = load.get(id) ?? [];
  const personWeek = DateTime.fromJSDate(monday.plus({ days: 3 }).toJSDate(), { zone: iv.timeZone }).toFormat("kkkk-WW");
  const thisWeek = starts.filter((d) => DateTime.fromJSDate(d, { zone: iv.timeZone }).toFormat("kkkk-WW") === personWeek).length;

  const view = buildWeekView({
    viewZone,
    personZone: iv.timeZone,
    weekOf: monday.toJSDate(),
    workStart: iv.workStart,
    workEnd: iv.workEnd,
    workDays: iv.workDays.split(",").map(Number),
    maxPerDay: iv.maxInterviewsPerDay,
    blocks,
    interviewStarts: starts,
    now,
  });
  return { interviewer: iv, view, thisWeek, calendarError, holdCount: holds.length };
}
