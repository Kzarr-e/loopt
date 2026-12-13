"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { decideReview } from "@/lib/candidates";
import { SchedulingError } from "@/lib/scheduling/service";

export async function decideAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const decision = formData.get("decision") === "decline" ? "decline" : "approve";
  let error: string | null = null;
  try {
    await decideReview({ token, decision, stageId: String(formData.get("stageId") ?? "") || undefined, note: String(formData.get("note") ?? "") || null });
  } catch (e) {
    if (!(e instanceof SchedulingError)) throw e;
    error = e.message;
  }
  revalidatePath("/", "layout");
  redirect(`/review/${encodeURIComponent(token)}${error ? `?error=${encodeURIComponent(error)}` : ""}`);
}
