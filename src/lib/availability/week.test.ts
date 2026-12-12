// Tests for the interviewer week view (the grid on /interviewers/[id]).
import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { buildWeekView, type WeekBlockInput, type WeekViewInput } from "./week";

const NY = "America/New_York";
const IST = "Asia/Kolkata";
const at = (iso: string, zone: string) => DateTime.fromISO(iso, { zone }).toJSDate();

function view(over: Partial<WeekViewInput>) {
  return buildWeekView({
    viewZone: NY,
    personZone: NY,
    weekOf: at("2026-12-16T12:00", NY),
    workStart: "09:00",
    workEnd: "17:00",
    workDays: [1, 2, 3, 4, 5],
    maxPerDay: 2,
    blocks: [],
    interviewStarts: [],
    now: at("2026-12-01T00:00", NY),
    ...over,
  });
}
const busy = (s: string, e: string, zone = NY, kind: WeekBlockInput["kind"] = "busy"): WeekBlockInput => ({ start: at(s, zone), end: at(e, zone), kind, label: kind });

describe("interviewer week view", () => {
  it("shows Monday–Sunday with working hours and free time around busy blocks and holds", () => {
    const v = view({ blocks: [busy("2026-12-14T10:00", "2026-12-14T11:00"), busy("2026-12-14T13:00", "2026-12-14T14:00", NY, "hold")] });
    expect(v.weekStart).toBe("2026-12-14");
    expect(v.days.map((d) => d.label)).toEqual(["Mon 14", "Tue 15", "Wed 16", "Thu 17", "Fri 18", "Sat 19", "Sun 20"]);
    const mon = v.days[0];
    expect(mon.work).toEqual([{ startMin: 540, endMin: 1020 }]);
    expect(mon.free.map((f) => [f.startMin, f.endMin])).toEqual([
      [540, 600],
      [660, 780],
      [840, 1020],
    ]);
    expect(mon.freeMinutes).toBe(360);
    expect(v.days[5].work).toEqual([]); // Saturday off
    expect(v.workMinutes).toBe(5 * 480);
    expect(v.freeMinutes).toBe(5 * 480 - 120);
    console.log(`    Mon free: ${mon.free.map((f) => `${f.startMin / 60}:00–${f.endMin / 60}:00`).join(", ")} · week free ${v.freeMinutes / 60}h of ${v.workMinutes / 60}h`);
  });

  it("projects a Hyderabad person's hours correctly onto a New York grid", () => {
    // 11:00–20:00 IST = 00:30–09:30 EST (IST is 10½ hours ahead in winter)
    const v = view({ personZone: IST, workStart: "11:00", workEnd: "20:00" });
    expect(v.days[0].work).toEqual([{ startMin: 30, endMin: 570 }]);
    expect(v.days[4].work).toEqual([{ startMin: 30, endMin: 570 }]); // Friday
    expect(v.days[6].work).toEqual([]); // Sunday in NY = still weekend in India
    expect(v.hourStart).toBe(0); // grid widens to show 12:30 AM
    expect(v.days[0].interviews).toBeNull(); // daily load only shown in their own zone
    console.log("    Priya-style 11:00–20:00 IST shows as 12:30 AM – 9:30 AM EST");
  });

  it("splits a block that crosses midnight into both days", () => {
    const v = view({ workStart: "00:00", workEnd: "23:59", blocks: [busy("2026-12-14T23:00", "2026-12-15T01:00")] });
    expect(v.days[0].blocks.map((b) => [b.startMin, b.endMin])).toEqual([[1380, 1440]]);
    expect(v.days[1].blocks.map((b) => [b.startMin, b.endMin])).toEqual([[0, 60]]);
  });

  it("keeps 9 AM at 9 AM across the US daylight-saving change (14 Mar 2027)", () => {
    const before = view({ weekOf: at("2027-03-09T12:00", NY) });
    const after = view({ weekOf: at("2027-03-16T12:00", NY) });
    expect(before.days[0].free[0].start.toISOString()).toBe("2027-03-08T14:00:00.000Z"); // 9 AM EST
    expect(after.days[0].free[0].start.toISOString()).toBe("2027-03-15T13:00:00.000Z"); // 9 AM EDT
    expect(after.days[0].work).toEqual(before.days[0].work);
    // A block over the 2 AM jump on the DST Sunday is drawn by the wall clock: 1 AM → 4 AM.
    const sun = view({ weekOf: at("2027-03-10T12:00", NY), blocks: [busy("2027-03-14T01:00", "2027-03-14T04:00")] });
    expect(sun.days[6].blocks.map((b) => [b.startMin, b.endMin])).toEqual([[60, 240]]);
  });

  it("counts interviews per day in the person's own zone and flags a full day", () => {
    const v = view({ interviewStarts: [at("2026-12-15T10:00", NY), at("2026-12-15T15:00", NY), at("2026-12-16T10:00", NY)] });
    expect(v.days.map((d) => d.interviews)).toEqual([0, 2, 1, 0, 0, 0, 0]);
    expect(v.days[1].dayFull).toBe(true);
    expect(v.days[2].dayFull).toBe(false);
  });

  it("finds the next free hour after 'now' and ignores gaps that are too short", () => {
    const v = view({
      now: at("2026-12-14T09:30", NY),
      blocks: [busy("2026-12-14T10:00", "2026-12-14T11:00"), busy("2026-12-14T11:15", "2026-12-14T12:00"), busy("2026-12-14T13:00", "2026-12-14T14:00", NY, "hold")],
    });
    // 9:30–10:00 is only 30 min, 11:00–11:15 is 15 min (hidden), 12:00–13:00 is the first full hour.
    expect(v.days[0].free.map((f) => [f.startMin, f.endMin])).toEqual([
      [540, 600],
      [720, 780],
      [840, 1020],
    ]);
    expect(v.nextFree?.start.toISOString()).toBe(at("2026-12-14T12:00", NY).toISOString());
  });

  it("returns no next free hour when the week is fully booked", () => {
    const v = view({ blocks: [busy("2026-12-14T00:00", "2026-12-21T00:00")] });
    expect(v.freeMinutes).toBe(0);
    expect(v.nextFree).toBeNull();
  });
});
