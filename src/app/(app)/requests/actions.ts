"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/auth";
import { cancelRequest, createAndSendRequest, SchedulingError } from "@/lib/scheduling/service";

export async function sendRequestAction(formData: FormData) {
  const user = await requireUser();
  const candidateId = String(formData.get("candidateId"));
  const stageId = String(formData.get("stageId"));
  const starts = formData.getAll("starts").map(String);
  let target: string;
  try {
    const res = await createAndSendRequest({ candidateId, stageId, starts, actor: user.email, createdById: user.id });
    target = `/requests/${res.request.id}?sent=${res.sent}&dropped=${res.dropped}`;
  } catch (e) {
    if (!(e instanceof SchedulingError)) throw e;
    target = `/requests/new?candidateId=${candidateId}&stageId=${stageId}&error=${encodeURIComponent(e.message)}`;
  }
  revalidatePath("/");
  redirect(target);
}

export async function cancelRequestAction(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("requestId"));
  await cancelRequest(id, user.email);
  revalidatePath("/");
  redirect(`/requests/${id}`);
}
