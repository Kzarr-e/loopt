// The hiring manager's private approval page. No login: the secret token in
// the link is the key (like the candidate's scheduling link). One click
// approves the candidate for a stage or marks them as not moving forward.
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getReview } from "@/lib/candidates";
import { fmtDay, zoneLabel } from "@/lib/time";
import { decideAction } from "./actions";

export const metadata: Metadata = { title: "Approve a candidate", robots: { index: false } };

export default async function ReviewPage({ params, searchParams }: PageProps<"/review/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const c = await getReview(token);
  const org = await db.organization.findFirst();
  const company = org?.name ?? "Loopt";
  const error = typeof sp.error === "string" ? sp.error : null;

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-3 text-sm font-semibold">
          <span className="grid h-6 w-6 place-items-center rounded-md bg-brand-600 text-xs text-white">{company[0]}</span>
          {company} <span className="font-normal text-slate-400">· candidate review</span>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-6">{children}</main>
    </div>
  );

  if (!c) {
    return shell(
      <div className="card p-6 text-center">
        <p className="font-semibold">This link isn&apos;t valid</p>
        <p className="mt-1 text-sm text-slate-500">It may have been replaced by a newer one. Check your latest email from the recruiting team.</p>
      </div>,
    );
  }

  const stages = c.job.plan?.stages ?? [];
  const zone = org?.timeZone ?? "UTC";

  if (c.status !== "applied") {
    const approved = c.status === "approved";
    const stage = stages.find((s) => s.id === c.approvedStageId);
    return shell(
      <div className="card p-6 text-center">
        <div className={`mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full text-xl ${approved ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{approved ? "✓" : "—"}</div>
        <p className="text-lg font-semibold">{approved ? `${c.name} is approved for the ${stage?.name ?? "interview"}` : `${c.name} is not moving forward`}</p>
        <p className="mt-1 text-sm text-slate-500">
          Decided{c.decidedBy ? ` by ${c.decidedBy}` : ""}
          {c.decidedAt ? ` on ${fmtDay(c.decidedAt, zone)}` : ""}.{approved ? " The recruiting team will schedule the interview and send you an invite." : ""}
        </p>
        {c.decisionNote && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">&ldquo;{c.decisionNote}&rdquo;</p>}
      </div>,
    );
  }

  return shell(
    <>
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      <div className="card p-5">
        <p className="text-sm text-slate-500">{c.job.title}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{c.name}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {zoneLabel(c.timeZone)} · applied {fmtDay(c.createdAt, zone)}
        </p>
        <p className="mt-1 text-sm text-slate-500">{c.email}</p>
      </div>

      <form action={decideAction} className="card mt-4 space-y-4 p-5">
        <input type="hidden" name="token" value={token} />
        <fieldset>
          <legend className="label">Approve for</legend>
          <div className="space-y-2">
            {stages.map((s, i) => (
              <label key={s.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
                <input type="radio" name="stageId" value={s.id} defaultChecked={i === 0} className="mt-1 accent-brand-600" />
                <span>
                  <span className="block font-medium">{s.name}</span>
                  <span className="block text-sm text-slate-500">
                    {s.sessions.map((x) => `${x.name} (${x.durationMin} min)`).join(" → ") || "No sessions yet"}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label className="label" htmlFor="note">
            Note for the recruiting team (optional)
          </label>
          <textarea id="note" name="note" rows={2} className="input" placeholder="e.g. Please include a system design round" />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button name="decision" value="approve" className="btn-primary py-3 text-base">
            ✓ Approve to interview
          </button>
          <button name="decision" value="decline" className="btn-secondary py-3 text-base">
            Not moving forward
          </button>
        </div>
        <p className="text-center text-xs text-slate-400">Your decision goes straight to the recruiting team.</p>
      </form>
    </>,
  );
}
