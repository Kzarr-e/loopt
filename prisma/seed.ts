// Demo data: 1 organization, 1 coordinator, 8 interviewers across 5 cities,
// 2 jobs with interview plans, 5 candidates, and realistic fake calendars for
// the next 3 weeks. Run with:  npm run db:seed   (or npm run setup)
import { PrismaClient } from "@prisma/client";
import { DateTime } from "luxon";

// Small deterministic random generator, so every reseed looks the same.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const MEETING_TITLES = [
  "1:1 with manager",
  "Sprint planning",
  "Design review",
  "Team standup (long)",
  "Customer call",
  "Architecture sync",
  "Focus time",
  "Lunch with team",
  "Quarterly planning",
  "Incident review",
  "Doctor appointment",
  "Roadmap review",
];

type Skill = [tag: string, level: "qualified" | "training"];

const INTERVIEWERS: {
  key: string;
  name: string;
  email: string;
  title: string;
  timeZone: string;
  workStart: string;
  workEnd: string;
  maxDay: number;
  maxWeek: number;
  skills: Skill[];
  interviewsThisWeek: number;
}[] = [
  { key: "sarah", name: "Sarah Chen", email: "sarah.chen@acme.test", title: "Engineering Director", timeZone: "America/New_York", workStart: "09:00", workEnd: "17:00", maxDay: 2, maxWeek: 5, skills: [["hiring-manager", "qualified"], ["system-design", "qualified"]], interviewsThisWeek: 2 },
  { key: "marcus", name: "Marcus Johnson", email: "marcus.johnson@acme.test", title: "Staff Engineer", timeZone: "America/Chicago", workStart: "09:00", workEnd: "17:00", maxDay: 2, maxWeek: 5, skills: [["java", "qualified"], ["culture", "qualified"]], interviewsThisWeek: 4 },
  { key: "emily", name: "Emily Davis", email: "emily.davis@acme.test", title: "Senior Engineer", timeZone: "America/Los_Angeles", workStart: "08:00", workEnd: "16:00", maxDay: 2, maxWeek: 4, skills: [["java", "qualified"], ["system-design", "training"]], interviewsThisWeek: 1 },
  { key: "david", name: "David Kim", email: "david.kim@acme.test", title: "VP Engineering", timeZone: "America/Los_Angeles", workStart: "09:00", workEnd: "17:00", maxDay: 1, maxWeek: 3, skills: [["hiring-manager", "qualified"], ["culture", "qualified"]], interviewsThisWeek: 1 },
  { key: "olivia", name: "Olivia Brown", email: "olivia.brown@acme.test", title: "Principal Engineer", timeZone: "Europe/London", workStart: "10:00", workEnd: "18:00", maxDay: 2, maxWeek: 5, skills: [["java", "qualified"], ["system-design", "qualified"]], interviewsThisWeek: 0 },
  { key: "james", name: "James Wilson", email: "james.wilson@acme.test", title: "Engineering Manager", timeZone: "Europe/London", workStart: "12:00", workEnd: "20:00", maxDay: 2, maxWeek: 4, skills: [["culture", "qualified"], ["system-design", "training"]], interviewsThisWeek: 2 },
  { key: "priya", name: "Priya Sharma", email: "priya.sharma@acme.test", title: "Senior Engineer", timeZone: "Asia/Kolkata", workStart: "12:00", workEnd: "21:00", maxDay: 2, maxWeek: 5, skills: [["java", "qualified"], ["system-design", "qualified"]], interviewsThisWeek: 3 },
  { key: "arjun", name: "Arjun Mehta", email: "arjun.mehta@acme.test", title: "Software Engineer", timeZone: "Asia/Kolkata", workStart: "11:00", workEnd: "20:00", maxDay: 2, maxWeek: 4, skills: [["java", "training"], ["culture", "training"]], interviewsThisWeek: 0 },
];

export async function seed(db: PrismaClient, log: (msg: string) => void = console.log) {
  log("Seeding Loopt demo data…");
  // Wipe in dependency order (safe to re-run).
  await db.auditLog.deleteMany();
  await db.message.deleteMany();
  await db.bookingInterviewer.deleteMany();
  await db.bookingSession.deleteMany();
  await db.booking.deleteMany();
  await db.slotHold.deleteMany();
  await db.scheduleRequest.deleteMany();
  await db.candidate.deleteMany();
  await db.interviewSession.deleteMany();
  await db.interviewStage.deleteMany();
  await db.interviewPlan.deleteMany();
  await db.job.deleteMany();
  await db.busyBlock.deleteMany();
  await db.interviewerSkill.deleteMany();
  await db.interviewer.deleteMany();
  await db.user.deleteMany();
  await db.organization.deleteMany();

  const org = await db.organization.create({
    data: { name: "Acme Robotics", timeZone: "America/New_York", emailDomain: "acme.test", holdHours: 24 },
  });
  await db.user.create({
    data: { name: "Kay (Coordinator)", email: "coordinator@loopt.dev", role: "coordinator", organizationId: org.id },
  });

  const random = rng(42);
  const ids: Record<string, string> = {};
  let busyCount = 0;
  let interviewCount = 0;

  for (const p of INTERVIEWERS) {
    const iv = await db.interviewer.create({
      data: {
        name: p.name,
        email: p.email,
        title: p.title,
        timeZone: p.timeZone,
        workStart: p.workStart,
        workEnd: p.workEnd,
        maxInterviewsPerDay: p.maxDay,
        maxInterviewsPerWeek: p.maxWeek,
        organizationId: org.id,
        skills: { create: p.skills.map(([tag, level]) => ({ tag, level })) },
      },
    });
    ids[p.key] = iv.id;

    // Fake calendar: from the start of this week to 3 weeks out.
    const zone = p.timeZone;
    const firstDay = DateTime.now().setZone(zone).startOf("week");
    const [ws] = p.workStart.split(":").map(Number);
    const [we] = p.workEnd.split(":").map(Number);
    const blocks: { start: Date; end: Date; title: string; kind: string }[] = [];
    for (let d = 0; d < 26; d++) {
      const day = firstDay.plus({ days: d });
      if (day.weekday > 5) continue;
      // 2–4 meetings a day, 30–90 minutes, on the half hour, inside working hours.
      const n = 2 + Math.floor(random() * 3);
      for (let k = 0; k < n; k++) {
        const slots = (we - ws) * 2 - 2;
        const startHalf = Math.floor(random() * slots);
        const len = [30, 30, 60, 60, 90][Math.floor(random() * 5)];
        const start = day.set({ hour: ws, minute: 0, second: 0, millisecond: 0 }).plus({ minutes: startHalf * 30 });
        blocks.push({
          start: start.toJSDate(),
          end: start.plus({ minutes: len }).toJSDate(),
          title: MEETING_TITLES[Math.floor(random() * MEETING_TITLES.length)],
          kind: "meeting",
        });
      }
    }
    // Interviews they already have this week (drives the "3 of 5 this week" load).
    for (let k = 0; k < p.interviewsThisWeek; k++) {
      const day = firstDay.plus({ days: k % 5 });
      const start = day.set({ hour: ws + 1 + (k % 3), minute: 0, second: 0, millisecond: 0 });
      blocks.push({ start: start.toJSDate(), end: start.plus({ minutes: 60 }).toJSDate(), title: "Interview (other candidate)", kind: "interview" });
      interviewCount++;
    }
    await db.busyBlock.createMany({ data: blocks.map((b) => ({ ...b, interviewerId: iv.id })) });
    busyCount += blocks.length;
  }

  // ── Jobs & interview plans ────────────────────────────────────────────────
  const backend = await db.job.create({
    data: {
      title: "Senior Backend Engineer",
      department: "Engineering",
      organizationId: org.id,
      hiringManagerId: ids.sarah,
      plan: {
        create: {
          stages: {
            create: [
              {
                name: "Phone screen",
                order: 1,
                sessions: { create: [{ name: "Technical phone screen", durationMin: 45, requiredSkill: "java", interviewerCount: 1, order: 1, bufferAfterMin: 10 }] },
              },
              {
                name: "Onsite loop",
                order: 2,
                sessions: {
                  create: [
                    { name: "Coding", durationMin: 60, requiredSkill: "java", interviewerCount: 1, order: 1, bufferBeforeMin: 10, bufferAfterMin: 10 },
                    { name: "System design", durationMin: 60, requiredSkill: "system-design", interviewerCount: 1, order: 2, bufferBeforeMin: 10, bufferAfterMin: 10 },
                    { name: "Hiring manager chat", durationMin: 45, requiredSkill: "hiring-manager", interviewerCount: 1, order: 3, bufferBeforeMin: 10, bufferAfterMin: 10 },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  });

  const em = await db.job.create({
    data: {
      title: "Engineering Manager, Platform",
      department: "Engineering",
      organizationId: org.id,
      hiringManagerId: ids.david,
      plan: {
        create: {
          stages: {
            create: [
              {
                name: "Hiring manager screen",
                order: 1,
                sessions: { create: [{ name: "Intro with hiring manager", durationMin: 30, requiredSkill: "hiring-manager", interviewerCount: 1, order: 1 }] },
              },
              {
                name: "Leadership panel",
                order: 2,
                sessions: { create: [{ name: "Leadership & culture panel", durationMin: 60, requiredSkill: "culture", interviewerCount: 3, order: 1, bufferBeforeMin: 5, bufferAfterMin: 5 }] },
              },
            ],
          },
        },
      },
    },
  });

  // ── Candidates ───────────────────────────────────────────────────────────
  // Everyone who applied shows on the job. Only candidates a recruiter or
  // hiring manager approved (for a specific stage) can be scheduled.
  const stage = (jobId: string, name: string) => db.interviewStage.findFirstOrThrow({ where: { name, plan: { jobId } } });
  const [phone, onsite, panel] = await Promise.all([stage(backend.id, "Phone screen"), stage(backend.id, "Onsite loop"), stage(em.id, "Leadership panel")]);
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
  const approved = (stageId: string, by: string, d: number) => ({ status: "approved", approvedStageId: stageId, decidedBy: by, decidedAt: daysAgo(d) });
  await db.candidate.createMany({
    data: [
      { name: "Ananya Rao", email: "ananya.rao@example.com", phone: "+91 98765 43210", timeZone: "Asia/Kolkata", jobId: backend.id, createdAt: daysAgo(12), ...approved(onsite.id, "Sarah Chen (hiring manager)", 1) },
      { name: "Michael Torres", email: "michael.torres@example.com", phone: "+1 212 555 0142", timeZone: "America/New_York", jobId: backend.id, createdAt: daysAgo(6), ...approved(phone.id, "Kay (Coordinator)", 2) },
      { name: "Sophie Laurent", email: "sophie.laurent@example.com", timeZone: "Europe/London", jobId: backend.id, createdAt: daysAgo(3) },
      { name: "Daniel Okafor", email: "daniel.okafor@example.com", timeZone: "Africa/Lagos", jobId: backend.id, createdAt: daysAgo(1) },
      { name: "Carlos Mendes", email: "carlos.mendes@example.com", timeZone: "America/Sao_Paulo", jobId: backend.id, createdAt: daysAgo(9), status: "not_moving_forward", decidedBy: "Sarah Chen (hiring manager)", decidedAt: daysAgo(4) },
      { name: "Wei Zhang", email: "wei.zhang@example.com", timeZone: "America/Los_Angeles", jobId: em.id, createdAt: daysAgo(10), ...approved(panel.id, "David Kim (hiring manager)", 1) },
      { name: "Fatima Khan", email: "fatima.khan@example.com", phone: "+1 312 555 0199", timeZone: "America/Chicago", jobId: em.id, createdAt: daysAgo(4) },
      { name: "Lena Fischer", email: "lena.fischer@example.com", timeZone: "Europe/Berlin", jobId: em.id, createdAt: daysAgo(2) },
    ],
  });

  log(`✔ 1 organization, 1 coordinator (coordinator@loopt.dev)`);
  log(`✔ ${INTERVIEWERS.length} interviewers in NY, Chicago, LA, London, Hyderabad`);
  log(`✔ ${busyCount} calendar blocks over ~3 weeks (${interviewCount} existing interviews)`);
  log(`✔ 2 jobs with interview plans, 8 candidates (3 approved to interview, 4 waiting for review, 1 not moving forward)`);
}

// Run directly (npm run db:seed), not when imported by tests.
if (process.argv[1]?.endsWith("seed.ts")) {
  const db = new PrismaClient();
  seed(db)
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => db.$disconnect());
}
