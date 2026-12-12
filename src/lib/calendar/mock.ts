// Fake calendars stored in our own database (BusyBlock table).
// Lets the whole product work end to end without Google/Microsoft accounts.
import { randomBytes } from "node:crypto";
import { db } from "../db";
import type { BusyInterval, CalendarProvider, CreateEventInput, CreatedEvent } from "./types";

function fakeMeetCode() {
  const a = "abcdefghijkmnopqrstuvwxyz";
  const pick = (n: number) => Array.from(randomBytes(n), (b) => a[b % a.length]).join("");
  return `${pick(3)}-${pick(4)}-${pick(3)}`;
}

export class MockCalendarProvider implements CalendarProvider {
  readonly name = "mock" as const;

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
