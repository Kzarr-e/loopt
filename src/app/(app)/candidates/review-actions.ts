"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/auth";
import { db } from "@/lib/db";
import { approveCandidate, declineCandidate, reopenCandidate, requestHiringManagerReview } from "@/lib/candidates";
import { SchedulingError } from "@/lib/scheduling/service";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Only same-site paths, so a crafted form can't bounce you elsewhere. */
function back(f: FormData, flash: Record<string, string>) {
  const raw = str(f, "returnTo");
  const path = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/candidates";
  const [base, query = ""] = path.split("?");
  const p = new URLSearchParams(query);
  for (const k of ["approved", "declined", "asked", "reopened", "error"]) p.delete(k);
  for (const [k, v] of Object.entries(flash)) p.set(k, v);
  return `${base}?${p.toString()}`;
}

async function me() {
  const user = await requireUser();
  const u = await db.user.findUnique({ where: { email: user.email } });
  return { email: user.email, name: u?.name ?? user.email };
}

export async function approveAction(f: FormData) {
  const user = await me();
  const candidateId = str(f, "candidateId");
  let target: string;
  try {
    const { candidate, stage } = await approveCandidate({ candidateId, stageId: str(f, "stageId"), decidedBy: user.name, actor: user.email, note: str(f, "note") || null });
    target = f.get("then") === "schedule" ? `/requests/new?candidateId=${candidateId}` : back(f, { approved: `${candidate.name} · ${stage.name}` });
  } catch (e) {
    if (!(e instanceof SchedulingError)) throw e;
    target = back(f, { error: e.message });
  }
  revalidatePath("/", "layout");
  redirect(target);
}

export async function declineAction(f: FormData) {
  const user = await me();
  const candidateId = str(f, "candidateId");
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  const r = await declineCandidate({ candidateId, decidedBy: user.name, actor: user.email, note: str(f, "note") || null });
  revalidatePath("/", "layout");
  redirect(back(f, { declined: `${c.name}${r.withdrawn ? ` · withdrew ${r.withdrawn} pending request${r.withdrawn === 1 ? "" : "s"}` : ""}${r.stillBooked.length ? " · still has a booked interview" : ""}` }));
}

export async function reopenAction(f: FormData) {
  const user = await me();
  const candidateId = str(f, "candidateId");
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  await reopenCandidate({ candidateId, actor: user.email });
  revalidatePath("/", "layout");
  redirect(back(f, { reopened: c.name }));
}

export async function askManagerAction(f: FormData) {
  const user = await me();
  let target: string;
  try {
    const r = await requestHiringManagerReview({ candidateId: str(f, "candidateId"), actor: user.email, askedByName: user.name.replace(/\s*\(.*\)$/, "") });
    target = back(f, { asked: r.managerName });
  } catch (e) {
    if (!(e instanceof SchedulingError)) throw e;
    target = back(f, { error: e.message });
  }
  revalidatePath("/", "layout");
  redirect(target);
}
