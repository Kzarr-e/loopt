// Review controls for one candidate: approve for a stage (optionally straight
// into scheduling), ask the hiring manager, or not moving forward.
import Link from "next/link";
import { approveAction, askManagerAction, declineAction, reopenAction } from "@/app/(app)/candidates/review-actions";
import { CANDIDATE_STATUS_LABEL, CANDIDATE_STATUS_STYLE, type CandidateStatus } from "@/lib/candidates";
import { fmtDay } from "@/lib/time";
import { StatusBadge } from "./ui";

export interface ReviewCandidate {
  id: string;
  status: string;
  approvedStageId: string | null;
  approvedStage?: { name: string } | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
  reviewToken: string | null;
  reviewRequestedAt: Date | null;
  reviewerName: string | null;
}

export function CandidateStatusChip({ status }: { status: string }) {
  const s = status as CandidateStatus;
  return <span className={`chip ${CANDIDATE_STATUS_STYLE[s] ?? CANDIDATE_STATUS_STYLE.applied}`}>{CANDIDATE_STATUS_LABEL[s] ?? status}</span>;
}

export function CandidateReview({
  c,
  stages,
  suggestedStageId,
  hiringManager,
  openRequest,
  returnTo,
  zone,
}: {
  c: ReviewCandidate;
  stages: { id: string; name: string }[];
  suggestedStageId: string | null;
  hiringManager: string | null;
  /** A live request for the approved stage, if any. */
  openRequest?: { id: string; status: string } | null;
  returnTo: string;
  zone: string;
}) {
  const hidden = (
    <>
      <input type="hidden" name="candidateId" value={c.id} />
      <input type="hidden" name="returnTo" value={returnTo} />
    </>
  );
  const decided = c.decidedBy && c.decidedAt ? `by ${c.decidedBy} · ${fmtDay(c.decidedAt, zone)}` : null;
  const hmFirst = hiringManager?.split(" ")[0];

  if (c.status === "not_moving_forward") {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500">
        {decided && <span>{decided}</span>}
        <form action={reopenAction}>
          {hidden}
          <button className="text-brand-700 hover:underline">Reconsider</button>
        </form>
      </div>
    );
  }

  const stagePicker = (
    <select name="stageId" defaultValue={suggestedStageId ?? stages[0]?.id} className="input w-auto py-1.5" aria-label="Interview stage">
      {stages.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );

  const notMovingForward = (
    <details className="group relative">
      <summary className="cursor-pointer list-none text-sm text-slate-500 hover:text-red-700">Not moving forward</summary>
      <form action={declineAction} className="absolute right-0 z-20 mt-2 w-72 space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
        {hidden}
        <label className="label" htmlFor={`note-${c.id}`}>
          Note (optional, internal)
        </label>
        <textarea id={`note-${c.id}`} name="note" rows={2} className="input" />
        <p className="text-xs text-slate-500">Any times waiting on the candidate are withdrawn. Booked interviews stay until you cancel them.</p>
        <button className="btn-danger w-full py-1.5">Confirm: not moving forward</button>
      </form>
    </details>
  );

  if (c.status === "approved") {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-sm text-slate-600">
          For <span className="font-medium text-slate-900">{c.approvedStage?.name ?? "—"}</span>
          {decided && <span className="text-slate-400"> · {decided}</span>}
        </p>
        {openRequest ? (
          <Link href={`/requests/${openRequest.id}`} className="inline-flex items-center gap-2 text-sm">
            <StatusBadge status={openRequest.status} />
          </Link>
        ) : (
          <Link href={`/requests/new?candidateId=${c.id}`} className="btn-primary px-3 py-1.5">
            Schedule →
          </Link>
        )}
        <details className="relative">
          <summary className="cursor-pointer list-none text-sm text-slate-500 hover:text-slate-800">Change stage</summary>
          <form action={approveAction} className="absolute right-0 z-20 mt-2 flex w-72 flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
            {hidden}
            {stagePicker}
            <button className="btn-secondary py-1.5">Approve</button>
          </form>
        </details>
        {notMovingForward}
      </div>
    );
  }

  // Waiting for review
  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={approveAction} className="flex flex-wrap items-center gap-2">
        {hidden}
        {stagePicker}
        <button name="then" value="schedule" className="btn-primary px-3 py-1.5">
          Approve & schedule
        </button>
        <button className="btn-secondary px-3 py-1.5">Approve</button>
      </form>
      {hiringManager && (
        <form action={askManagerAction}>
          {hidden}
          {c.reviewToken && c.reviewRequestedAt ? (
            <button className="rounded-lg px-2 py-1.5 text-sm text-amber-800 hover:bg-amber-50" title="Send the approval link again">
              Waiting on {hmFirst} since {fmtDay(c.reviewRequestedAt, zone)} · resend
            </button>
          ) : (
            <button className="rounded-lg px-2 py-1.5 text-sm text-brand-700 hover:bg-brand-50">Ask {hmFirst} to approve</button>
          )}
        </form>
      )}
      {notMovingForward}
    </div>
  );
}

/** Flash messages after a review action. */
export function reviewFlash(sp: Record<string, string | string[] | undefined>) {
  const v = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : null);
  if (v("error")) return { tone: "error" as const, text: v("error")! };
  if (v("approved")) return { tone: "success" as const, text: `✓ Approved: ${v("approved")}. They now show in New request.` };
  if (v("asked")) return { tone: "info" as const, text: `Sent ${v("asked")} a one-click approval link (see Outbox). You'll get an email when they decide.` };
  if (v("declined")) return { tone: "info" as const, text: `Marked not moving forward: ${v("declined")}.` };
  if (v("reopened")) return { tone: "info" as const, text: `${v("reopened")} is back to waiting for review.` };
  return null;
}
