// Fake calendars stored in our own database (BusyBlock table).
// Lets the whole product work end to end without Google/Microsoft accounts.
import { randomBytes } from "node:crypto";
import { db } from "../db";
import type { BusyInterval, CalendarLookup, CalendarProvider, CreateEventInput, CreatedEvent } from "./types";
import { demoCalendarBlocks, directoryFor } from "./mock-directory";

function fakeMeetCode() {
  const a = "abcdefghijkmnopqrstuvwxyz";
  const pick = (n: number) => Array.from(randomBytes(n), (b) => a[b % a.length]).join("");
  return `${pick(3)}-${pick(4)}-${pick(3)}`;
}

export class MockCalendarProvider implements CalendarProvider {
  readonly name = "mock" as const;

  /** Demo stand-in for a company directory lookup (see mock-directory.ts). */
  async lookup(email: string): Promise<CalendarLookup> {
    const address = email.trim().toLowerCase();
    const org = await db.organization.findFirst();
    const domain = org?.emailDomain?.toLowerCase();
    const company = org?.name ?? "your company";
    if (!domain || !address.endsWith(`@${domain}`)) {
      return {
        found: false,
        provider: "mock",
        message: domain
          ? `Not an @${domain} address. Loopt can see ${company} calendars only. Outside people will connect their own calendar (Phase 3).`
          : "No company email domain is set, so Loopt can't look up calendars.",
      };
    }
    const person = directoryFor(domain).find((p) => p.email === address);
    if (person) {
      return { found: true, provider: "mock", ...person, workDays: person.workDays ?? [1, 2, 3, 4, 5], message: `Found in the ${company} calendar (demo directory).` };
    }
    // People already added as interviewers are in the directory too.
    const existing = await db.interviewer.findUnique({ where: { email: address } });
    if (existing && existing.calendarProvider === "mock") {
      return {
        found: true,
        provider: "mock",
        name: existing.name,
        title: existing.title ?? undefined,
        timeZone: existing.timeZone,
        workStart: existing.workStart,
        workEnd: existing.workEnd,
        workDays: existing.workDays.split(",").map(Number),
        message: `Found in the ${company} calendar (demo directory).`,
      };
    }
    return { found: false, provider: "mock", message: `No one at ${company} has this address. Check the spelling.` };
  }

  /** Give a newly added demo interviewer a realistic fake calendar. */
  async provisionDemoCalendar(interviewerId: string, p: { email: string; timeZone: string; workStart: string; workEnd: string; workDays: number[] }, from = new Date()) {
    const blocks = demoCalendarBlocks(p, from);
    await db.busyBlock.createMany({ data: blocks.map((b) => ({ ...b, interviewerId })) });
    return blocks.length;
  }

  async getFreeBusy(interviewerIds: string[], from: Date, to: Date) {
    const rows = await db.busyBlock.findMany({
      where: { interviewerId: { in: interviewerIds }, start: { lt: to }, end: { gt: from } },
      select: { interviewerId: true, start: true, end: true }, // never select titles here
      orderBy: { start: "asc" },
    });
    const map = new Map<string, BusyInterval[]>(interviewerIds.map((id) => [id, []]));
    for (const r of rows) map.get(r.interviewerId)!.push({ start: r.start, end: r.end });
    return map;
  }

  async createEvent(input: CreateEventInput): Promise<CreatedEvent> {
    const ev = await db.busyBlock.create({
      data: {
        interviewerId: input.interviewerId,
        start: input.start,
        end: input.end,
        title: input.title,
        kind: "interview",
        bookingId: input.bookingId,
      },
    });
    return { eventId: `mock_${ev.id}`, videoLink: input.withVideo ? `https://meet.loopt.dev/${fakeMeetCode()}` : undefined };
  }

  async deleteEvent(_interviewerId: string, eventId: string) {
    await db.busyBlock.deleteMany({ where: { id: eventId.replace(/^mock_/, "") } });
  }
}
