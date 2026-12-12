// Adding interviewers by email: helpers + the real database flow (mock calendar).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { seed } from "../../prisma/seed";
import {
  InterviewerError,
  bulkAddInterviewers,
  checkEmail,
  createInterviewer,
  loadInterviewerWeek,
  nameFromEmail,
  parseEmailList,
  suggestEmail,
  updateInterviewer,
  validateInterviewer,
  type InterviewerInput,
} from "./interviewers";
import { computeOptions, loadEngineInterviewers } from "./scheduling/service";

const log = (...a: unknown[]) => console.log("   ", ...a);

const base: InterviewerInput = {
  email: "x@acme.test",
  name: "X",
  timeZone: "America/New_York",
  workStart: "09:00",
  workEnd: "17:00",
  workDays: [1, 2, 3, 4, 5],
  maxInterviewsPerDay: 2,
  maxInterviewsPerWeek: 5,
  skills: [],
};

describe("interviewer helpers", () => {
  it("guesses a name from an email address", () => {
    expect(nameFromEmail("arjun.mehta@acme.com")).toBe("Arjun Mehta");
    expect(nameFromEmail("j_wilson2@acme.com")).toBe("J Wilson");
    expect(nameFromEmail("mary-jane.watson+recruiting@x.io")).toBe("Mary Jane Watson");
    expect(nameFromEmail("PRIYA@acme.com")).toBe("Priya");
  });

  it("reads a pasted list in any format (Outlook To: line, commas, new lines)", () => {
    const r = parseEmailList(`"Nina Patel" <Nina.Patel@acme.test>; lucas.martin@acme.test,
      mei.tanaka@acme.test  nina.patel@acme.test   not-an-email`);
    expect(r.emails).toEqual([{ email: "nina.patel@acme.test", name: "Nina Patel" }, { email: "lucas.martin@acme.test" }, { email: "mei.tanaka@acme.test" }]);
    expect(r.invalid).toEqual(["not-an-email"]);
  });

  it("suggests the right address for a typo", () => {
    const known = ["arjun.mehta@acme.test", "priya.sharma@acme.test"];
    expect(suggestEmail("arjun.mheta@acme.test", known)).toBe("arjun.mehta@acme.test");
    expect(suggestEmail("priya.sharma@acme.tset", known)).toBe("priya.sharma@acme.test");
    expect(suggestEmail("someone.else@acme.test", known)).toBeNull();
  });

  it("rejects settings that would cause scheduling mistakes", () => {
    expect(validateInterviewer(base)).toEqual([]);
    expect(validateInterviewer({ ...base, timeZone: "Mars/Olympus" })).toContain("Pick a valid time zone.");
    expect(validateInterviewer({ ...base, workStart: "17:00", workEnd: "09:00" })[0]).toMatch(/end at least 1 hour after/);
    expect(validateInterviewer({ ...base, workDays: [] })).toContain("Pick at least one working day.");
    expect(validateInterviewer({ ...base, maxInterviewsPerDay: 4, maxInterviewsPerWeek: 3 })).toContain("The weekly limit can't be lower than the daily limit.");
  });
});

describe("adding interviewers by email (database + mock calendar)", () => {
  beforeAll(async () => {
    await seed(db, () => {});
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("looks up a coworker by email and fills in name, time zone and hours", async () => {
    const r = await checkEmail("Mei.Tanaka@acme.test");
    expect(r.status).toBe("found");
    expect(r.defaults).toMatchObject({ name: "Mei Tanaka", title: "Engineering Manager", timeZone: "Asia/Tokyo", workStart: "10:00", workEnd: "18:00" });
    log(`mei.tanaka@acme.test → ${r.defaults.name}, ${r.defaults.timeZone}, ${r.defaults.workStart}–${r.defaults.workEnd}`);
  });

  it("says when someone is already an interviewer, and catches typos and outside addresses", async () => {
    expect((await checkEmail("arjun.mehta@acme.test")).status).toBe("exists");
    const typo = await checkEmail("arjun.mheta@acme.test");
    expect(typo.status).toBe("not_found");
    expect(typo.suggestion).toBe("arjun.mehta@acme.test");
    const outside = await checkEmail("someone@gmail.com");
    expect(outside.status).toBe("not_found");
    expect(outside.message).toMatch(/Not an @acme.test address/);
    log(`typo → "Did you mean ${typo.suggestion}?" · gmail → ${outside.message}`);
  });

  it("adds a coworker, gives them a demo calendar, and the engine can schedule them", async () => {
    const { interviewer, calendarFound } = await createInterviewer(
      { ...base, email: "rahul.verma@acme.test", name: "Rahul Verma", timeZone: "Asia/Kolkata", workStart: "11:00", workEnd: "20:00", skills: [{ tag: "java", level: "qualified" }] },
      "test",
    );
    expect(calendarFound).toBe(true);
    expect(interviewer.calendarProvider).toBe("mock");
    const blocks = await db.busyBlock.count({ where: { interviewerId: interviewer.id } });
    expect(blocks).toBeGreaterThan(20);

    const now = new Date();
    const { people } = await loadEngineInterviewers(now, new Date(now.getTime() + 14 * 86_400_000));
    expect(people.some((p) => p.id === interviewer.id)).toBe(true);
    log(`added Rahul Verma · ${blocks} demo busy blocks · in the scheduling pool: yes`);

    await expect(createInterviewer({ ...base, email: "rahul.verma@acme.test", name: "Rahul again" }, "test")).rejects.toBeInstanceOf(InterviewerError);
  });

  it("never auto-schedules someone whose calendar Loopt can't see", async () => {
    const { interviewer, calendarFound } = await createInterviewer(
      { ...base, email: "contractor@gmail.com", name: "Outside Contractor", skills: [{ tag: "hiring-manager", level: "qualified" }] },
      "test",
    );
    expect(calendarFound).toBe(false);
    expect(interviewer.calendarProvider).toBe("none");
    const now = new Date();
    const { people } = await loadEngineInterviewers(now, new Date(now.getTime() + 14 * 86_400_000));
    expect(people.some((p) => p.id === interviewer.id)).toBe(false);

    // Even for a session that needs their skill, no option ever uses them.
    const stage = await db.interviewStage.findFirstOrThrow({ where: { name: "Hiring manager screen" } });
    const cand = await db.candidate.findFirstOrThrow({ where: { name: "Wei Zhang" } });
    const { result } = await computeOptions({ candidateId: cand.id, stageId: stage.id, days: 14 });
    const used = new Set(result.options.flatMap((o) => o.sessions.flatMap((s) => [...s.interviewerIds, ...s.shadowIds])));
    expect(used.has(interviewer.id)).toBe(false);
    log(`contractor@gmail.com saved with calendar "none" → excluded from ${result.options.length} options`);
  });

  it("bulk-adds a pasted list: adds coworkers, skips duplicates, typos and outsiders", async () => {
    const r = await bulkAddInterviewers("Nina Patel <nina.patel@acme.test>, lucas.martin@acme.test\npriya.sharma@acme.test\ncarlos.riviera@acme.test\nfriend@yahoo.com", "test");
    expect(r.added.map((a) => a.name)).toEqual(["Nina Patel", "Lucas Martin"]);
    expect(r.skipped.map((s) => s.email)).toEqual(["priya.sharma@acme.test", "carlos.riviera@acme.test", "friend@yahoo.com"]);
    expect(r.skipped[1].suggestion).toBe("carlos.rivera@acme.test");
    const lucas = await db.interviewer.findUniqueOrThrow({ where: { email: "lucas.martin@acme.test" } });
    expect(lucas.timeZone).toBe("Europe/Paris");
    log(`bulk: added ${r.added.map((a) => a.name).join(", ")} · skipped ${r.skipped.map((s) => `${s.email} (${s.reason.split(".")[0]})`).join("; ")}`);
  });

  it("edits skills: change level, add and remove in one save", async () => {
    const emily = await db.interviewer.findUniqueOrThrow({ where: { email: "emily.davis@acme.test" }, include: { skills: true } });
    expect(emily.skills.map((s) => `${s.tag}:${s.level}`).sort()).toEqual(["java:qualified", "system-design:training"]);
    await updateInterviewer(
      emily.id,
      { ...base, name: emily.name, timeZone: emily.timeZone, workStart: "08:00", workEnd: "16:00", skills: [{ tag: "system-design", level: "qualified" }, { tag: "culture", level: "training" }] },
      "test",
    );
    const after = await db.interviewerSkill.findMany({ where: { interviewerId: emily.id }, orderBy: { tag: "asc" } });
    expect(after.map((s) => `${s.tag}:${s.level}`)).toEqual(["culture:training", "system-design:qualified"]);
  });

  it("loads a week view with busy time but never meeting titles", async () => {
    const sarah = await db.interviewer.findUniqueOrThrow({ where: { email: "sarah.chen@acme.test" } });
    const { view, thisWeek } = await loadInterviewerWeek(sarah.id, new Date(), sarah.timeZone);
    const labels = new Set(view.days.flatMap((d) => d.blocks.map((b) => b.label)));
    expect(labels.has("Busy")).toBe(true);
    for (const title of ["1:1 with manager", "Sprint planning", "Doctor appointment", "Customer call"]) expect(labels.has(title)).toBe(false);
    expect(thisWeek).toBeGreaterThanOrEqual(0);
    log(`Sarah's week: ${Math.round(view.freeMinutes / 60)}h free of ${Math.round(view.workMinutes / 60)}h · labels shown: ${[...labels].join(", ")}`);
  });
});
