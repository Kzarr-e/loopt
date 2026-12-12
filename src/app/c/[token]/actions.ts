"use server";
// Candidate actions. No login: the secret token in the link is the key.
import { redirect } from "next/navigation";
import { bookOption, candidateNeedsNewTimes, SchedulingError } from "@/lib/scheduling/service";

export type ActionState = { error?: string } | undefined;

export async function bookAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const token = String(formData.get("token"));
  try {
    await bookOption({
      token,
      optionIndex: Number(formData.get("optionIndex")),
      candidateTimeZone: String(formData.get("timeZone") ?? ""),
    });
  } catch (e) {
    if (e instanceof SchedulingError) return { error: e.message };
    throw e;
  }
  redirect(`/c/${token}?booked=1`);
}

export async function noneWorkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const token = String(formData.get("token"));
  const note = String(formData.get("note") ?? "");
  if (!note.trim()) return { error: "Tell us a little about when you're free, so we can find better times." };
  try {
    await candidateNeedsNewTimes({ token, note, reason: "none_work" });
  } catch (e) {
    if (e instanceof SchedulingError) return { error: e.message };
    throw e;
  }
  redirect(`/c/${token}`);
}

export async function askNewTimesAction(formData: FormData) {
  const token = String(formData.get("token"));
  await candidateNeedsNewTimes({ token, reason: "expired", note: String(formData.get("note") ?? "") });
  redirect(`/c/${token}`);
}
