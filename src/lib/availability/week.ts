// Builds one interviewer's week as a grid: working hours, busy time, Loopt
// interviews, holds, and what's actually free. Pure (no database), so the
// time-zone maths is unit tested in week.test.ts.
import { DateTime } from "luxon";

export type WeekBlockKind = "busy" | "interview" | "loopt" | "hold";

export interface WeekBlockInput {
  start: Date;
  end: Date;
  kind: WeekBlockKind;
  label: string;
  sub?: string;
  href?: string;
}

export interface WeekViewInput {
  /** Zone the grid is drawn in (the interviewer's own, or the coordinator's). */
  viewZone: string;
  /** The interviewer's zone: working hours and daily load are defined there. */
  personZone: string;
  /** Any moment inside the week to show; the grid runs Monday–Sunday in viewZone. */
  weekOf: Date;
  workStart: string;
  workEnd: string;
  workDays: number[];
  maxPerDay: number;
  blocks: WeekBlockInput[];
  /** Interview start times that count toward load (Loopt + other interviews). */
  interviewStarts: Date[];
  now: Date;
  /** Ignore free gaps shorter than this. Default 30. */
  minFreeMinutes?: number;
}

/** Minutes on the local clock of that day (0–1440). */
export interface Span {
  startMin: number;
  endMin: number;
}

export interface WeekDay {
  date: string; // yyyy-MM-dd in viewZone
  label: string; // "Mon 14"
  isToday: boolean;
  work: Span[];
  blocks: (WeekBlockInput & Span)[];
  free: (Span & { start: Date; end: Date })[];
  freeMinutes: number;
  /** Interviews that day in the person's own zone (only when viewZone === personZone). */
  interviews: number | null;
  dayFull: boolean;
}

export interface WeekView {
  weekStart: string; // yyyy-MM-dd (Monday, viewZone)
  prevWeek: string;
  nextWeek: string;
  days: WeekDay[];
  /** Hours to draw (e.g. 7 → 19), wide enough to show all work time and blocks. */
  hourStart: number;
  hourEnd: number;
  freeMinutes: number;
  workMinutes: number;
  /** First free stretch of at least an hour that hasn't started yet. */
  nextFree: { start: Date; end: Date } | null;
}

interface Iv {
  s: number;
  e: number;
}

function merge(list: Iv[]): Iv[] {
  const sorted = [...list].sort((a, b) => a.s - b.s);
  const out: Iv[] = [];
  for (const x of sorted) {
    const last = out[out.length - 1];
    if (last && x.s <= last.e) last.e = Math.max(last.e, x.e);
    else out.push({ ...x });
  }
  return out;
}

function subtract(from: Iv[], minus: Iv[]): Iv[] {
  let result = from.map((x) => ({ ...x }));
  for (const m of merge(minus)) {
    const next: Iv[] = [];
    for (const r of result) {
      if (m.e <= r.s || m.s >= r.e) next.push(r);
      else {
        if (m.s > r.s) next.push({ s: r.s, e: m.s });
        if (m.e < r.e) next.push({ s: m.e, e: r.e });
      }
    }
    result = next;
  }
  return result;
}

const hhmm = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
};

/** Local clock minutes of a UTC instant on a given local day (clamped to 0–1440). */
function clockMin(ms: number, dayStart: DateTime, dayEndMs: number, zone: string) {
  if (ms <= dayStart.toMillis()) return 0;
  if (ms >= dayEndMs) return 24 * 60;
  const t = DateTime.fromMillis(ms, { zone });
  return t.hour * 60 + t.minute;
}

export function buildWeekView(input: WeekViewInput): WeekView {
  const minFree = input.minFreeMinutes ?? 30;
  const monday = DateTime.fromJSDate(input.weekOf, { zone: input.viewZone }).startOf("week");
  const weekStartMs = monday.toMillis();
  const weekEndMs = monday.plus({ weeks: 1 }).toMillis();

  // Working hours as real instants, built in the person's own zone (one day
  // either side so a different view zone still sees the edges).
  const work: Iv[] = [];
  const personFirst = DateTime.fromMillis(weekStartMs, { zone: input.personZone }).startOf("day").minus({ days: 1 });
  for (let d = 0; d < 9; d++) {
    const day = personFirst.plus({ days: d });
    if (!input.workDays.includes(day.weekday)) continue;
    const s = day.plus({ minutes: hhmm(input.workStart) }).toMillis();
    const e = day.plus({ minutes: hhmm(input.workEnd) }).toMillis();
    work.push({ s, e });
  }

  const blocksMs = input.blocks.map((b) => ({ b, s: b.start.getTime(), e: b.end.getTime() })).filter((x) => x.e > weekStartMs && x.s < weekEndMs);
  const freeAll = subtract(merge(work), blocksMs.map((x) => ({ s: x.s, e: x.e }))).filter((f) => f.e - f.s >= minFree * 60_000);

  // Daily load in the person's own zone (that's how limits are enforced).
  const loadByDay = new Map<string, number>();
  for (const d of input.interviewStarts) {
    const key = DateTime.fromJSDate(d, { zone: input.personZone }).toISODate()!;
    loadByDay.set(key, (loadByDay.get(key) ?? 0) + 1);
  }
  const sameZone = input.viewZone === input.personZone;

  const todayKey = DateTime.fromJSDate(input.now, { zone: input.viewZone }).toISODate();
  const days: WeekDay[] = [];
  let lo = 24 * 60;
  let hi = 0;
  let freeMinutes = 0;
  let workMinutes = 0;

  for (let i = 0; i < 7; i++) {
    const day = monday.plus({ days: i });
    const ds = day.toMillis();
    const de = day.plus({ days: 1 }).toMillis();
    const clip = (s: number, e: number) => ({ s: Math.max(s, ds), e: Math.min(e, de) });
    const toSpan = (s: number, e: number): Span => ({ startMin: clockMin(s, day, de, input.viewZone), endMin: clockMin(e, day, de, input.viewZone) });

    const dayWork = work.filter((w) => w.e > ds && w.s < de).map((w) => clip(w.s, w.e));
    const dayBlocks = blocksMs.filter((x) => x.e > ds && x.s < de).map((x) => ({ ...x.b, ...toSpan(Math.max(x.s, ds), Math.min(x.e, de)) }));
    const dayFree = freeAll
      .filter((f) => f.e > ds && f.s < de)
      .map((f) => clip(f.s, f.e))
      .filter((f) => f.e - f.s >= minFree * 60_000)
      .map((f) => ({ ...toSpan(f.s, f.e), start: new Date(f.s), end: new Date(f.e) }));

    const workSpans = dayWork.map((w) => toSpan(w.s, w.e));
    for (const sp of [...workSpans, ...dayBlocks]) {
      lo = Math.min(lo, sp.startMin);
      hi = Math.max(hi, sp.endMin);
    }
    const dayFreeMin = dayFree.reduce((t, f) => t + (f.end.getTime() - f.start.getTime()) / 60_000, 0);
    freeMinutes += dayFreeMin;
    workMinutes += dayWork.reduce((t, w) => t + (w.e - w.s) / 60_000, 0);

    const key = day.toISODate()!;
    const interviews = sameZone ? (loadByDay.get(key) ?? 0) : null;
    days.push({
      date: key,
      label: day.toFormat("ccc d"),
      isToday: key === todayKey,
      work: workSpans,
      blocks: dayBlocks,
      free: dayFree,
      freeMinutes: Math.round(dayFreeMin),
      interviews,
      dayFull: interviews !== null && interviews >= input.maxPerDay,
    });
  }

  const nowMs = input.now.getTime();
  const next = freeAll.map((f) => ({ s: Math.max(f.s, nowMs), e: f.e })).find((f) => f.s >= weekStartMs && f.s < weekEndMs && f.e - f.s >= 60 * 60_000);

  // Draw at least 8:00–18:00, widened to fit everything.
  const hourStart = Math.min(8, Math.floor((lo === 24 * 60 ? 8 * 60 : lo) / 60));
  const hourEnd = Math.max(18, Math.ceil((hi === 0 ? 18 * 60 : hi) / 60));

  return {
    weekStart: monday.toISODate()!,
    prevWeek: monday.minus({ weeks: 1 }).toISODate()!,
    nextWeek: monday.plus({ weeks: 1 }).toISODate()!,
    days,
    hourStart,
    hourEnd,
    freeMinutes: Math.round(freeMinutes),
    workMinutes: Math.round(workMinutes),
    nextFree: next ? { start: new Date(next.s), end: new Date(next.e) } : null,
  };
}
