// A pretend company directory for demo mode.
//
// With real calendars (Phase 3), Loopt looks a coworker up in the company's
// Google Workspace or Microsoft 365 directory by email. In demo mode this list
// plays that role: these are Acme Robotics employees who are NOT interviewers
// yet, so you can try "Add interviewer → type their email" and watch Loopt
// fill in their name, time zone and working hours by itself.
import { DateTime } from "luxon";

export interface DirectoryPerson {
  email: string;
  name: string;
  title: string;
  timeZone: string;
  workStart: string;
  workEnd: string;
  workDays?: number[];
}

/** Local part only; the domain is the organization's emailDomain. */
export const DEMO_DIRECTORY: (Omit<DirectoryPerson, "email"> & { local: string })[] = [
  { local: "nina.patel", name: "Nina Patel", title: "Senior Engineer", timeZone: "America/Toronto", workStart: "09:00", workEnd: "17:00" },
  { local: "lucas.martin", name: "Lucas Martin", title: "Staff Engineer", timeZone: "Europe/Paris", workStart: "09:00", workEnd: "17:30" },
  { local: "mei.tanaka", name: "Mei Tanaka", title: "Engineering Manager", timeZone: "Asia/Tokyo", workStart: "10:00", workEnd: "18:00" },
  { local: "carlos.rivera", name: "Carlos Rivera", title: "Senior Engineer", timeZone: "America/Denver", workStart: "08:00", workEnd: "16:00" },
  { local: "rahul.verma", name: "Rahul Verma", title: "Senior Engineer", timeZone: "Asia/Kolkata", workStart: "11:00", workEnd: "20:00" },
  { local: "grace.lee", name: "Grace Lee", title: "Product Manager", timeZone: "America/Los_Angeles", workStart: "09:00", workEnd: "17:00" },
  { local: "tom.oconnor", name: "Tom O'Connor", title: "Engineering Manager", timeZone: "Europe/Dublin", workStart: "09:00", workEnd: "17:00" },
  { local: "aisha.bello", name: "Aisha Bello", title: "Principal Engineer", timeZone: "Europe/London", workStart: "09:30", workEnd: "17:30" },
];

export function directoryFor(domain: string): DirectoryPerson[] {
  return DEMO_DIRECTORY.map(({ local, ...p }) => ({ ...p, email: `${local}@${domain}` }));
}

// ── Fake calendar for a newly added demo interviewer ───────────────────────

function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/**
 * Realistic busy blocks for ~3.5 weeks starting the week of `from`:
 * 2–4 meetings per working day, 30–90 minutes, on the half hour, inside
 * working hours. Deterministic per email, so the same person always gets
 * the same calendar.
 */
export function demoCalendarBlocks(p: { email: string; timeZone: string; workStart: string; workEnd: string; workDays: number[] }, from: Date) {
  const random = rng(hashString(p.email.toLowerCase()));
  const first = DateTime.fromJSDate(from, { zone: p.timeZone }).startOf("week");
  const ws = toMin(p.workStart);
  const we = toMin(p.workEnd);
  const blocks: { start: Date; end: Date; title: string; kind: string }[] = [];
  const titles = ["1:1 with manager", "Team sync", "Design review", "Planning", "Customer call", "Focus time", "Lunch", "Project check-in"];
  for (let d = 0; d < 26; d++) {
    const day = first.plus({ days: d });
    if (!p.workDays.includes(day.weekday)) continue;
    const n = 2 + Math.floor(random() * 3);
    for (let k = 0; k < n; k++) {
      const len = [30, 30, 60, 60, 90][Math.floor(random() * 5)];
      const slots = Math.max(1, Math.floor((we - ws - len) / 30) + 1);
      const startMin = ws + Math.floor(random() * slots) * 30;
      const start = day.startOf("day").plus({ minutes: startMin });
      blocks.push({ start: start.toJSDate(), end: start.plus({ minutes: len }).toJSDate(), title: titles[Math.floor(random() * titles.length)], kind: "meeting" });
    }
  }
  return blocks;
}
