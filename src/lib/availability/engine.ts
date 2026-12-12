// ─────────────────────────────────────────────────────────────────────────────
// The availability engine — the heart of Loopt.
//
// In plain English, for every possible start time (every 30 minutes by default):
//   1. Lay the interview sessions out back-to-back, in order.
//   2. For each session, find interviewers who:
//        • have the required skill at "qualified" level,
//        • are inside their own working hours (in their own time zone),
//        • have nothing on their calendar (or held for another candidate)
//          during the session plus their buffer before/after,
//        • are under their daily and weekly interview limits,
//        • are not already in another session of this same loop.
//   3. Pick the least-busy people first (fewest interviews this week) so the
//      load is spread fairly.
//   4. Optionally add an in-training "shadow" if one happens to be free.
// Then pick a good spread of the working start times (different days,
// candidate-friendly hours first) and return the top few.
// ─────────────────────────────────────────────────────────────────────────────

import { DateTime } from "luxon";
import type {
  EngineInterviewer,
  EngineSession,
  FindOptionsInput,
  FindOptionsResult,
  Interval,
  ScheduleOption,
  SessionAssignment,
} from "./types";

const MINUTE = 60_000;

/** "09:30" → 570 */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** Interviewer with pre-computed lookups so each check is cheap. */
interface Prepared {
  src: EngineInterviewer;
  busy: Interval[]; // sorted by start
  dayCounts: Map<string, number>;
  weekCounts: Map<string, number>;
  workStartMin: number;
  workEndMin: number;
  skillLevels: Map<string, string>;
}

function localKeys(date: Date, zone: string) {
  const dt = DateTime.fromJSDate(date, { zone });
  return {
    dt,
    day: dt.toISODate()!,
    week: dt.toFormat("kkkk-'W'WW"), // ISO week (Mon–Sun) in that person's zone
  };
}

function prepare(i: EngineInterviewer): Prepared {
  const dayCounts = new Map<string, number>();
  const weekCounts = new Map<string, number>();
  for (const start of i.interviews) {
    const k = localKeys(start, i.timeZone);
    dayCounts.set(k.day, (dayCounts.get(k.day) ?? 0) + 1);
    weekCounts.set(k.week, (weekCounts.get(k.week) ?? 0) + 1);
  }
  return {
    src: i,
    busy: [...i.busy].sort((a, b) => a.start.getTime() - b.start.getTime()),
    dayCounts,
    weekCounts,
    workStartMin: hhmmToMinutes(i.workStart),
    workEndMin: hhmmToMinutes(i.workEnd),
    skillLevels: new Map(i.skills.map((s) => [s.tag, s.level])),
  };
}

function overlaps(busy: Interval[], start: Date, end: Date): boolean {
  const s = start.getTime();
  const e = end.getTime();
  for (const b of busy) {
    if (b.start.getTime() >= e) break; // sorted: nothing later can overlap
    if (b.end.getTime() > s) return true;
  }
  return false;
}

function insideWorkingHours(p: Prepared, start: Date, end: Date): boolean {
  const zone = p.src.timeZone;
  const ls = DateTime.fromJSDate(start, { zone });
  const le = DateTime.fromJSDate(end, { zone });
  if (ls.toISODate() !== le.toISODate()) return false; // must not cross midnight
  if (!p.src.workDays.includes(ls.weekday)) return false;
  const startMin = ls.hour * 60 + ls.minute;
  const endMin = le.hour * 60 + le.minute;
  return startMin >= p.workStartMin && endMin <= p.workEndMin;
}

function loadOf(p: Prepared, at: Date) {
  const k = localKeys(at, p.src.timeZone);
  return {
    day: p.dayCounts.get(k.day) ?? 0,
    week: p.weekCounts.get(k.week) ?? 0,
  };
}

function isFree(p: Prepared, s: EngineSession, start: Date, end: Date): boolean {
  if (!p.src.active) return false;
  if (!insideWorkingHours(p, start, end)) return false;
  const padded = {
    start: new Date(start.getTime() - s.bufferBeforeMin * MINUTE),
    end: new Date(end.getTime() + s.bufferAfterMin * MINUTE),
  };
  if (overlaps(p.busy, padded.start, padded.end)) return false;
  const load = loadOf(p, start);
  return load.day < p.src.maxPerDay && load.week < p.src.maxPerWeek;
}

function hasSkill(p: Prepared, skill: string | null | undefined, level: "qualified" | "training") {
  if (!skill) return level === "qualified"; // no skill needed: anyone qualifies, nobody shadows
  return p.skillLevels.get(skill) === level;
}

/** Least loaded first (week, then day), then by name so results are stable. */
function byFairness(at: Date) {
  return (a: Prepared, b: Prepared) => {
    const la = loadOf(a, at);
    const lb = loadOf(b, at);
    return la.week - lb.week || la.day - lb.day || a.src.name.localeCompare(b.src.name);
  };
}

/**
 * Try to build the whole loop starting exactly at `start`.
 * Returns null if any session can't be staffed.
 */
function evaluatePrepared(
  start: Date,
  sessions: EngineSession[],
  people: Prepared[],
  includeShadows: boolean,
): Omit<ScheduleOption, "candidateFriendly"> | null {
  const used = new Set<string>();
  const out: SessionAssignment[] = [];
  let cursor = start;

  for (const s of sessions) {
    const sStart = cursor;
    const sEnd = new Date(sStart.getTime() + s.durationMin * MINUTE);

    const eligible = people
      .filter((p) => !used.has(p.src.id) && hasSkill(p, s.requiredSkill, "qualified") && isFree(p, s, sStart, sEnd))
      .sort(byFairness(sStart));
    if (eligible.length < s.interviewerCount) return null;

    const chosen = eligible.slice(0, s.interviewerCount);
    chosen.forEach((p) => used.add(p.src.id));

    const shadowIds: string[] = [];
    if (includeShadows && s.requiredSkill) {
      const trainee = people
        .filter((p) => !used.has(p.src.id) && hasSkill(p, s.requiredSkill, "training") && isFree(p, s, sStart, sEnd))
        .sort(byFairness(sStart))[0];
      if (trainee) {
        used.add(trainee.src.id);
        shadowIds.push(trainee.src.id);
      }
    }

    out.push({
      sessionId: s.id,
      sessionName: s.name,
      start: sStart,
      end: sEnd,
      interviewerIds: chosen.map((p) => p.src.id),
      shadowIds,
    });
    cursor = sEnd; // next session starts right after (back-to-back for the candidate)
  }
  return { start, end: cursor, sessions: out };
}

function isCandidateFriendly(
  start: Date,
  end: Date,
  zone: string | undefined,
  hours: { start: string; end: string },
): boolean {
  if (!zone) return true;
  const ls = DateTime.fromJSDate(start, { zone });
  const le = DateTime.fromJSDate(end, { zone });
  if (ls.toISODate() !== le.toISODate()) return false;
  return ls.hour * 60 + ls.minute >= hhmmToMinutes(hours.start) && le.hour * 60 + le.minute <= hhmmToMinutes(hours.end);
}

function sortedSessions(sessions: EngineSession[]) {
  return [...sessions].sort((a, b) => a.order - b.order);
}

/**
 * Check one specific start time (used right before booking, in case
 * calendars changed since the options were sent).
 */
export function evaluateStart(
  start: Date,
  input: Pick<FindOptionsInput, "sessions" | "interviewers" | "includeShadows" | "candidateTimeZone" | "candidatePreferredHours">,
): ScheduleOption | null {
  const people = input.interviewers.map(prepare);
  const opt = evaluatePrepared(start, sortedSessions(input.sessions), people, input.includeShadows ?? true);
  if (!opt) return null;
  return {
    ...opt,
    candidateFriendly: isCandidateFriendly(
      opt.start,
      opt.end,
      input.candidateTimeZone,
      input.candidatePreferredHours ?? { start: "08:00", end: "20:00" },
    ),
  };
}

/** Explain in plain English why nothing (or little) was found. */
function diagnose(sessions: EngineSession[], interviewers: EngineInterviewer[]): string[] {
  const problems: string[] = [];
  const active = interviewers.filter((i) => i.active);
  for (const s of sessions) {
    const qualified = s.requiredSkill
      ? active.filter((i) => i.skills.some((k) => k.tag === s.requiredSkill && k.level === "qualified"))
      : active;
    if (qualified.length < s.interviewerCount) {
      problems.push(
        `"${s.name}" needs ${s.interviewerCount} qualified interviewer(s)` +
          (s.requiredSkill ? ` for "${s.requiredSkill}"` : "") +
          `, but only ${qualified.length} active one(s) exist.`,
      );
    }
  }
  if (problems.length === 0) {
    problems.push(
      "No start time works for everyone in this search window: try a longer window, " +
        "fewer interviewers, or check working hours across time zones and load limits.",
    );
  }
  return problems;
}

/** Find the best interview options. */
export function findOptions(input: FindOptionsInput): FindOptionsResult {
  const step = (input.stepMinutes ?? 30) * MINUTE;
  const maxOptions = input.maxOptions ?? 8;
  const perDay = input.maxOptionsPerDay ?? 2;
  const minGap = (input.minGapMinutes ?? 90) * MINUTE;
  const includeShadows = input.includeShadows ?? true;
  const prefHours = input.candidatePreferredHours ?? { start: "08:00", end: "20:00" };
  const sessions = sortedSessions(input.sessions);

  if (sessions.length === 0) {
    return { options: [], totalFeasible: 0, problems: ["This stage has no interview sessions yet."] };
  }

  const people = input.interviewers.map(prepare);
  const totalMs = sessions.reduce((sum, s) => sum + s.durationMin * MINUTE, 0);

  // Start on a clean step boundary (e.g. :00 or :30 UTC).
  let t = Math.ceil(input.searchStart.getTime() / step) * step;
  const feasible: ScheduleOption[] = [];
  for (; t + totalMs <= input.searchEnd.getTime(); t += step) {
    const opt = evaluatePrepared(new Date(t), sessions, people, includeShadows);
    if (opt) {
      feasible.push({
        ...opt,
        candidateFriendly: isCandidateFriendly(opt.start, opt.end, input.candidateTimeZone, prefHours),
      });
    }
  }

  if (feasible.length === 0) {
    return { options: [], totalFeasible: 0, problems: diagnose(sessions, input.interviewers) };
  }

  // Group by the candidate's calendar day, best first within each day.
  const zone = input.candidateTimeZone ?? "UTC";
  const byDay = new Map<string, ScheduleOption[]>();
  for (const o of feasible) {
    const day = DateTime.fromJSDate(o.start, { zone }).toISODate()!;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day)!.push(o);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => Number(b.candidateFriendly) - Number(a.candidateFriendly) || a.start.getTime() - b.start.getTime());
  }

  // Round-robin across days so the candidate gets a real choice of days.
  const picked: ScheduleOption[] = [];
  const pickedPerDay = new Map<string, ScheduleOption[]>();
  const days = [...byDay.keys()].sort();
  let progress = true;
  while (picked.length < maxOptions && progress) {
    progress = false;
    for (const day of days) {
      if (picked.length >= maxOptions) break;
      const already = pickedPerDay.get(day) ?? [];
      if (already.length >= perDay) continue;
      const next = byDay
        .get(day)!
        .find((o) => !already.includes(o) && already.every((p) => Math.abs(p.start.getTime() - o.start.getTime()) >= minGap));
      if (!next) continue;
      already.push(next);
      pickedPerDay.set(day, already);
      picked.push(next);
      progress = true;
    }
  }

  picked.sort((a, b) => a.start.getTime() - b.start.getTime());
  const problems: string[] = [];
  if (picked.length < Math.min(3, maxOptions)) {
    problems.push(`Only ${picked.length} option(s) found. Consider widening the search window.`);
  }
  return { options: picked, totalFeasible: feasible.length, problems };
}
