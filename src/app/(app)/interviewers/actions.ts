"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/auth";
import {
  InterviewerError,
  bulkAddInterviewers,
  checkEmail,
  createInterviewer,
  interviewerFromForm,
  setInterviewerActive,
  updateInterviewer,
  type EmailCheck,
} from "@/lib/interviewers";

export type FormState = { errors: string[] } | null;
export type BulkState = Awaited<ReturnType<typeof bulkAddInterviewers>> | null;

/** Live lookup while the coordinator types an email. */
export async function checkEmailAction(email: string): Promise<EmailCheck> {
  await requireUser();
  return checkEmail(email);
}

export async function createInterviewerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  let id: string;
  let found: boolean;
  try {
    const r = await createInterviewer(interviewerFromForm(formData), user.email);
    id = r.interviewer.id;
    found = r.calendarFound;
  } catch (e) {
    if (e instanceof InterviewerError) return { errors: e.problems };
    throw e;
  }
  revalidatePath("/interviewers");
  const name = String(formData.get("name") ?? "");
  if (formData.get("next") === "another") redirect(`/interviewers/new?added=${encodeURIComponent(name)}`);
  redirect(`/interviewers/${id}?added=${found ? "calendar" : "nocalendar"}`);
}

export async function bulkAddAction(_prev: BulkState, formData: FormData): Promise<BulkState> {
  const user = await requireUser();
  const result = await bulkAddInterviewers(String(formData.get("emails") ?? ""), user.email);
  revalidatePath("/interviewers");
  return result;
}

export async function updateInterviewerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  try {
    // Email can't change here: a different email means a different calendar.
    await updateInterviewer(id, interviewerFromForm(formData), user.email);
  } catch (e) {
    if (e instanceof InterviewerError) return { errors: e.problems };
    throw e;
  }
  revalidatePath("/interviewers");
  redirect(`/interviewers/${id}?saved=1`);
}

export async function setActiveAction(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  await setInterviewerActive(id, formData.get("active") === "1", user.email);
  revalidatePath("/interviewers");
  redirect(`/interviewers/${id}`);
}
