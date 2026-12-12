import { describe, expect, it } from "vitest";
import { evaluateStart, findOptions } from "./engine";
import type { EngineInterviewer, EngineSession, ScheduleOption } from "./types";
import { fmtTime, toZone } from "../time";

// ── helpers ──────────────────────────────────────────────────────────────────
const Z = (iso: string) => new Date(iso); // all test times are written in UTC ("Z")

function person(id: string, over: Partial<EngineInterviewer> = {}): EngineInterviewer {
  return {
    id,
    name: id,
    timeZone: "America/New_York",
    workStart: "09:00",
    workEnd: "17:00",
    workDays: [1, 2, 3, 4, 5],
    maxPerDay: 3,
    maxPerWeek: 10,
    active: true,
    skills: [],
    busy: [],
    interviews: [],
    ...over,
  };
}

function session(id: string, over: Partial<EngineSession> = {}): EngineSession {
  return {
    id,
    name: id,
    durationMin: 60,
    requiredSkill: null,
    interviewerCount: 1,
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    order: 0,
    ...over,
  };
}

const q = (tag: string) => ({ tag, level: "qualified" as const });
const t = (tag: string) => ({ tag, level: "training" as const });

/** Ask for every feasible slot (no spreading), handy for exact assertions. */
const ALL = { maxOptions: 500, maxOptionsPerDay: 500, minGapMinutes: 0 };

const iso = (o: ScheduleOption) => o.start.toISOString();

// Monday 11 Jan 2027 (winter: New York = UTC-5, London = UTC+0, India = UTC+5:30)
const MON = "2027-01-11";
const TUE = "2027-01-12";

// ── tests ────────────────────────────────────────────────────────────────────
describe("availability engine", () => {
  it("only offers times inside the interviewer's working hours (their own time zone)", () => {
    const res = findOptions({
      sessions: [session("chat")],
      interviewers: [person("sam")], // New York, 9–5
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z(`${TUE}T00:00:00Z`),
      ...ALL,
    });
    // 9:00 NY = 14:00 UTC, last 60-min slot starts 16:00 NY = 21:00 UTC
    expect(res.options.length).toBe(15);
    expect(iso(res.options[0])).toBe(`${MON}T14:00:00.000Z`);
    expect(iso(res.options.at(-1)!)).toBe(`${MON}T21:00:00.000Z`);
  });

  it("schedules a panel of 3 sessions in order, back-to-back, with the right skills and no double-booking", () => {
    const sessions = [
      session("coding", { requiredSkill: "java", order: 1 }),
      session("design", { requiredSkill: "system-design", order: 2 }),
      session("hm", { requiredSkill: "hiring-manager", durationMin: 45, order: 3 }),
    ];
    const interviewers = [
      person("ana", { skills: [q("java"), q("system-design")] }),
      person("ben", { skills: [q("java")] }),
      person("cal", { skills: [q("system-design")], busy: [{ start: Z(`${MON}T15:00:00Z`), end: Z(`${MON}T16:00:00Z`) }] }),
      person("dee", { skills: [q("hiring-manager")] }),
    ];
    const res = findOptions({ sessions, interviewers, searchStart: Z(`${MON}T00:00:00Z`), searchEnd: Z(`${TUE}T00:00:00Z`), ...ALL });
    expect(res.options.length).toBeGreaterThan(0);

    for (const o of res.options) {
      expect(o.sessions.map((s) => s.sessionId)).toEqual(["coding", "design", "hm"]);
      expect(o.sessions[1].start.getTime()).toBe(o.sessions[0].end.getTime());
      expect(o.sessions[2].start.getTime()).toBe(o.sessions[1].end.getTime());
      expect(o.end.getTime() - o.start.getTime()).toBe((60 + 60 + 45) * 60_000);

      const ids = o.sessions.flatMap((s) => [...s.interviewerIds, ...s.shadowIds]);
      expect(new Set(ids).size).toBe(ids.length); // nobody in two sessions
      expect(["ana", "ben"]).toContain(o.sessions[0].interviewerIds[0]);
      expect(["ana", "cal"]).toContain(o.sessions[1].interviewerIds[0]);
      expect(o.sessions[2].interviewerIds).toEqual(["dee"]);

      // cal is busy 15:00–16:00 UTC, so cal must never be assigned over it
      const design = o.sessions[1];
      if (design.interviewerIds[0] === "cal") {
        expect(design.end <= Z(`${MON}T15:00:00Z`) || design.start >= Z(`${MON}T16:00:00Z`)).toBe(true);
      }
    }
  });

  it("supports a true panel: one session with 3 interviewers at the same time", () => {
    const res = findOptions({
      sessions: [session("panel", { requiredSkill: "culture", interviewerCount: 3 })],
      interviewers: [
        person("a", { skills: [q("culture")] }),
        person("b", { skills: [q("culture")] }),
        person("c", { skills: [q("culture")], busy: [{ start: Z(`${MON}T14:00:00Z`), end: Z(`${MON}T20:00:00Z`) }] }),
      ],
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z(`${TUE}T00:00:00Z`),
      ...ALL,
    });
    expect(res.options.map(iso)).toEqual([`${MON}T20:00:00.000Z`, `${MON}T20:30:00.000Z`, `${MON}T21:00:00.000Z`]);
    expect([...res.options[0].sessions[0].interviewerIds].sort()).toEqual(["a", "b", "c"]);
  });

  it("respects buffers before and after a session", () => {
    const busy = [
      { start: Z(`${MON}T14:00:00Z`), end: Z(`${MON}T15:00:00Z`) }, // 9–10 NY
      { start: Z(`${MON}T17:00:00Z`), end: Z(`${MON}T18:00:00Z`) }, // 12–1 NY
    ];
    const res = findOptions({
      sessions: [session("chat", { bufferBeforeMin: 15, bufferAfterMin: 30 })],
      interviewers: [person("sam", { busy })],
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z(`${TUE}T00:00:00Z`),
      stepMinutes: 15,
      ...ALL,
    });
    const starts = res.options.map(iso);
    expect(starts).not.toContain(`${MON}T15:00:00.000Z`); // would leave no 15-min buffer before
    expect(starts).toContain(`${MON}T15:15:00.000Z`); // first legal start
    expect(starts).toContain(`${MON}T15:30:00.000Z`); // ends 16:30 + 30 min buffer = 17:00, OK
    expect(starts).not.toContain(`${MON}T15:45:00.000Z`); // buffer would run into the 17:00 meeting
    expect(starts).not.toContain(`${MON}T18:00:00.000Z`); // no 15-min buffer after the 12–1 meeting
    expect(starts).toContain(`${MON}T18:15:00.000Z`);
  });

  it("handles a loop across New York and Hyderabad time zones", () => {
    const sessions = [
      session("hm", { requiredSkill: "hiring-manager", order: 1 }),
      session("coding", { requiredSkill: "java", order: 2 }),
    ];
    const ny = person("sarah", { timeZone: "America/New_York", skills: [q("hiring-manager")] }); // 9–5 NY = 14:00–22:00 UTC
    const hyd = person("priya", { timeZone: "Asia/Kolkata", workStart: "12:00", workEnd: "21:00", skills: [q("java")] }); // 12–9pm IST = 06:30–15:30 UTC

    const res = findOptions({ sessions, interviewers: [ny, hyd], searchStart: Z(`${TUE}T00:00:00Z`), searchEnd: Z(`2027-01-13T00:00:00Z`), ...ALL });
    // Their hours only overlap 14:00–15:30 UTC (90 minutes). Two 60-minute sessions
    // back-to-back need 120 minutes: hm 14:00–15:00, then coding 15:00–16:00 runs past
    // Priya's 9pm IST. So nothing fits...
    expect(res.options).toEqual([]);

    const flipped = findOptions({
      // ...but two 45-minute sessions fit exactly once.
      sessions: [session("hm", { requiredSkill: "hiring-manager", order: 1, durationMin: 45 }), session("coding", { requiredSkill: "java", order: 2, durationMin: 45 })],
      interviewers: [ny, hyd],
      searchStart: Z(`${TUE}T00:00:00Z`),
      searchEnd: Z(`2027-01-13T00:00:00Z`),
      ...ALL,
    });
    // hm 14:00–14:45, coding 14:45–15:30 (= 8:15pm–9:00pm IST). Exactly one fit.
    expect(flipped.options.map(iso)).toEqual([`${TUE}T14:00:00.000Z`]);
    const o = flipped.options[0];
    expect(fmtTime(o.sessions[1].start, "Asia/Kolkata")).toBe("8:15 PM");
    expect(fmtTime(o.sessions[1].end, "Asia/Kolkata")).toBe("9:00 PM");
    expect(fmtTime(o.start, "America/New_York")).toBe("9:00 AM");
    // A candidate in Hyderabad sees the start as 7:30 PM their time
    expect(fmtTime(o.start, "Asia/Kolkata")).toBe("7:30 PM");
  });

  it("finds nothing when NY and Hyderabad both keep standard 9–5 hours (no overlap) and says why", () => {
    const res = findOptions({
      sessions: [session("panel", { interviewerCount: 2 })],
      interviewers: [person("ny"), person("hyd", { timeZone: "Asia/Kolkata" })],
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z(`2027-01-16T00:00:00Z`),
    });
    expect(res.options).toEqual([]);
    expect(res.problems[0]).toMatch(/No start time works/);
  });

  it("follows daylight-saving changes (US clocks move on 14 Mar 2027, UK not until 28 Mar)", () => {
    const sessions = [session("panel", { interviewerCount: 2 })];
    const interviewers = [person("ny", { timeZone: "America/New_York" }), person("ldn", { timeZone: "Europe/London" })];

    const before = findOptions({ sessions, interviewers, searchStart: Z("2027-03-08T00:00:00Z"), searchEnd: Z("2027-03-09T00:00:00Z"), ...ALL });
    // Mon 8 Mar: NY is UTC-5 → 9am NY = 14:00 UTC; London 5pm = 17:00 UTC
    expect(before.options.map(iso)).toEqual(["2027-03-08T14:00:00.000Z", "2027-03-08T14:30:00.000Z", "2027-03-08T15:00:00.000Z", "2027-03-08T15:30:00.000Z", "2027-03-08T16:00:00.000Z"]);

    const after = findOptions({ sessions, interviewers, searchStart: Z("2027-03-15T00:00:00Z"), searchEnd: Z("2027-03-16T00:00:00Z"), ...ALL });
    // Mon 15 Mar: NY is now UTC-4 → 9am NY = 13:00 UTC; London still UTC+0
    expect(after.options.map(iso)[0]).toBe("2027-03-15T13:00:00.000Z");
    expect(after.options.length).toBe(7);
    expect(fmtTime(after.options[0].start, "America/New_York")).toBe("9:00 AM");
    expect(fmtTime(after.options[0].start, "Europe/London")).toBe("1:00 PM");
  });

  it("never books someone past their weekly limit", () => {
    const busyWeek = [Z(`${MON}T15:00:00Z`), Z(`${MON}T16:00:00Z`), Z(`${TUE}T15:00:00Z`), Z(`${TUE}T16:00:00Z`), Z(`${TUE}T17:00:00Z`)];
    const res = findOptions({
      sessions: [session("coding", { requiredSkill: "java" })],
      interviewers: [person("maxed", { skills: [q("java")], maxPerWeek: 5, interviews: busyWeek })],
      searchStart: Z(`2027-01-13T00:00:00Z`),
      searchEnd: Z(`2027-01-16T00:00:00Z`),
    });
    expect(res.options).toEqual([]);

    // Next week the count resets
    const nextWeek = findOptions({
      sessions: [session("coding", { requiredSkill: "java" })],
      interviewers: [person("maxed", { skills: [q("java")], maxPerWeek: 5, interviews: busyWeek })],
      searchStart: Z(`2027-01-18T00:00:00Z`),
      searchEnd: Z(`2027-01-19T00:00:00Z`),
    });
    expect(nextWeek.options.length).toBeGreaterThan(0);
  });

  it("never books someone past their daily limit", () => {
    const res = findOptions({
      sessions: [session("coding")],
      interviewers: [person("busy", { maxPerDay: 2, interviews: [Z(`${MON}T14:00:00Z`), Z(`${MON}T20:00:00Z`)] })],
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z(`2027-01-13T00:00:00Z`),
      ...ALL,
    });
    expect(res.options.every((o) => o.start >= Z(`${TUE}T00:00:00Z`))).toBe(true);
    expect(res.options.length).toBe(15); // all of Tuesday
  });

  it("spreads load fairly: picks the qualified person with the fewest interviews this week", () => {
    const res = findOptions({
      sessions: [session("coding", { requiredSkill: "java" })],
      interviewers: [
        person("alice", { skills: [q("java")], interviews: [Z(`${MON}T15:00:00Z`), Z(`${MON}T16:00:00Z`), Z(`${MON}T17:00:00Z`)] }),
        person("bob", { skills: [q("java")], interviews: [Z(`${MON}T15:00:00Z`)] }),
      ],
      searchStart: Z(`${TUE}T00:00:00Z`),
      searchEnd: Z(`2027-01-13T00:00:00Z`),
    });
    expect(res.options.length).toBeGreaterThan(0);
    for (const o of res.options) expect(o.sessions[0].interviewerIds).toEqual(["bob"]);
  });

  it("adds an in-training shadow when one is free, but never requires one", () => {
    const base = {
      sessions: [session("coding", { requiredSkill: "java" })],
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z(`${TUE}T00:00:00Z`),
      ...ALL,
    };
    const freeTrainee = findOptions({ ...base, interviewers: [person("pro", { skills: [q("java")] }), person("newbie", { skills: [t("java")] })] });
    expect(freeTrainee.options[0].sessions[0].interviewerIds).toEqual(["pro"]);
    expect(freeTrainee.options[0].sessions[0].shadowIds).toEqual(["newbie"]);

    const busyTrainee = findOptions({
      ...base,
      interviewers: [person("pro", { skills: [q("java")] }), person("newbie", { skills: [t("java")], busy: [{ start: Z(`${MON}T00:00:00Z`), end: Z(`${TUE}T00:00:00Z`) }] })],
    });
    expect(busyTrainee.options.length).toBe(15);
    expect(busyTrainee.options[0].sessions[0].shadowIds).toEqual([]);

    const onlyTrainee = findOptions({ ...base, interviewers: [person("newbie", { skills: [t("java")] })] });
    expect(onlyTrainee.options).toEqual([]); // a trainee alone can never run the interview
  });

  it("returns no options (with a clear reason) when nobody has the skill", () => {
    const res = findOptions({
      sessions: [session("rust", { requiredSkill: "rust" })],
      interviewers: [person("a", { skills: [q("java")] })],
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z(`2027-01-25T00:00:00Z`),
    });
    expect(res.options).toEqual([]);
    expect(res.problems[0]).toContain('"rust"');
  });

  it("returns no options when everyone is fully booked", () => {
    const res = findOptions({
      sessions: [session("chat")],
      interviewers: [person("a", { busy: [{ start: Z(`${MON}T00:00:00Z`), end: Z(`2027-01-16T00:00:00Z`) }] })],
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z(`2027-01-16T00:00:00Z`),
    });
    expect(res.options).toEqual([]);
    expect(res.totalFeasible).toBe(0);
  });

  it("skips weekends and inactive interviewers", () => {
    const weekend = findOptions({
      sessions: [session("chat")],
      interviewers: [person("a")],
      searchStart: Z("2027-01-16T00:00:00Z"), // Saturday
      searchEnd: Z("2027-01-18T00:00:00Z"),
    });
    expect(weekend.options).toEqual([]);

    const inactive = findOptions({
      sessions: [session("chat")],
      interviewers: [person("a", { active: false })],
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z(`${TUE}T00:00:00Z`),
    });
    expect(inactive.options).toEqual([]);
  });

  it("returns a spread of top options: limited count, sorted, at most 2 per day, prefers candidate-friendly hours", () => {
    const res = findOptions({
      sessions: [session("chat")],
      interviewers: [person("a", { timeZone: "America/Los_Angeles" })], // 9–5 LA = 17:00–01:00 UTC
      searchStart: Z(`${MON}T00:00:00Z`),
      searchEnd: Z("2027-01-25T00:00:00Z"),
      candidateTimeZone: "America/New_York",
    });
    expect(res.options.length).toBe(8);
    const starts = res.options.map((o) => o.start.getTime());
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    const perDay = new Map<string, number>();
    for (const o of res.options) {
      const d = toZone(o.start, "America/New_York").toISODate()!;
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
    }
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(2);
    // LA working hours (9–5) are 12pm–8pm in New York, all inside the candidate's 8am–8pm.
    expect(res.options.every((o) => o.candidateFriendly)).toBe(true);
  });

  it("re-checks a single start time before booking (evaluateStart)", () => {
    const interviewers = [person("a")];
    const sessions = [session("chat")];
    expect(evaluateStart(Z(`${MON}T15:00:00Z`), { sessions, interviewers })).not.toBeNull();
    // someone booked over it meanwhile
    const taken = [person("a", { busy: [{ start: Z(`${MON}T15:30:00Z`), end: Z(`${MON}T16:00:00Z`) }] })];
    expect(evaluateStart(Z(`${MON}T15:00:00Z`), { sessions, interviewers: taken })).toBeNull();
  });
});
