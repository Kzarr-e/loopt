"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const int = (f: FormData, k: string, def: number, min = 0, max = 600) => {
  const n = Number(f.get(k));
  return Number.isFinite(n) && f.get(k) !== "" ? Math.min(max, Math.max(min, Math.round(n))) : def;
};

export async function createJob(formData: FormData) {
  const user = await requireUser();
  const title = str(formData, "title");
  if (!title) redirect("/jobs?error=1");
  const org = await db.organization.findFirstOrThrow();
  const job = await db.job.create({
    data: {
      title,
      department: str(formData, "department") || null,
      organizationId: org.id,
      hiringManagerId: str(formData, "hiringManagerId") || null,
      plan: { create: {} },
    },
  });
  await audit(user.email, "job.created", "Job", job.id, { title });
  redirect(`/jobs/${job.id}`);
}

export async function addStage(formData: FormData) {
  const user = await requireUser();
  const jobId = str(formData, "jobId");
  const name = str(formData, "name");
  const plan = await db.interviewPlan.upsert({ where: { jobId }, update: {}, create: { jobId }, include: { stages: true } });
  if (name) {
    const stage = await db.interviewStage.create({ data: { planId: plan.id, name, order: plan.stages.length + 1 } });
    await audit(user.email, "stage.created", "InterviewStage", stage.id, { name });
  }
  revalidatePath(`/jobs/${jobId}`);
  redirect(`/jobs/${jobId}`);
}

export async function addSession(formData: FormData) {
  const user = await requireUser();
  const jobId = str(formData, "jobId");
  const stageId = str(formData, "stageId");
  const name = str(formData, "name");
  if (name) {
    const count = await db.interviewSession.count({ where: { stageId } });
    const s = await db.interviewSession.create({
      data: {
        stageId,
        name,
        order: count + 1,
        durationMin: int(formData, "durationMin", 60, 10, 480),
        requiredSkill: str(formData, "requiredSkill") || null,
        interviewerCount: int(formData, "interviewerCount", 1, 1, 6),
        bufferBeforeMin: int(formData, "bufferBeforeMin", 0, 0, 60),
        bufferAfterMin: int(formData, "bufferAfterMin", 0, 0, 60),
        mode: str(formData, "mode") === "in_person" ? "in_person" : "video",
        room: str(formData, "room") || null,
      },
    });
    await audit(user.email, "session.created", "InterviewSession", s.id, { name });
  }
  revalidatePath(`/jobs/${jobId}`);
  redirect(`/jobs/${jobId}`);
}

export async function deleteSession(formData: FormData) {
  const user = await requireUser();
  const jobId = str(formData, "jobId");
  const id = str(formData, "sessionId");
  const used = await db.bookingSession.count({ where: { sessionId: id } });
  if (used > 0) redirect(`/jobs/${jobId}?error=in_use`);
  await db.interviewSession.delete({ where: { id } });
  await audit(user.email, "session.deleted", "InterviewSession", id);
  revalidatePath(`/jobs/${jobId}`);
  redirect(`/jobs/${jobId}`);
}
