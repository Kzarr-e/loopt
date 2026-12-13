import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { Flash, PageHeader } from "@/components/ui";
import { CandidateReview, CandidateStatusChip, reviewFlash } from "@/components/candidate-review";
import { reviewRows } from "@/lib/candidates";
import { fmtDay, zoneLabel } from "@/lib/time";
import { addSession, addStage, deleteSession } from "../actions";

export default async function JobPage({ params, searchParams }: PageProps<"/jobs/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const job = await db.job.findUnique({
    where: { id },
    include: { hiringManager: true, plan: { include: { stages: { include: { sessions: { orderBy: { order: "asc" } } }, orderBy: { order: "asc" } } } } },
  });
  if (!job) notFound();
  const [candidates, org] = await Promise.all([reviewRows({ jobId: job.id }), db.organization.findFirstOrThrow()]);
  const flash = reviewFlash(sp);
  const waiting = candidates.filter((c) => c.status === "applied").length;
  const approvedCount = candidates.filter((c) => c.status === "approved").length;
  const active = candidates.filter((c) => c.status !== "not_moving_forward");
  const closed = candidates.filter((c) => c.status === "not_moving_forward");
  const skills = (await db.interviewerSkill.findMany({ distinct: ["tag"], select: { tag: true } })).map((s) => s.tag).sort();

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/jobs" className="text-slate-500 hover:text-slate-800">← Jobs</Link></p>
      <PageHeader title={job.title} subtitle={`${job.department ?? ""} · Hiring manager: ${job.hiringManager?.name ?? "not set"}`} />
      {sp.error === "in_use" && <Flash tone="error">That session is part of a booked interview, so it can&apos;t be deleted.</Flash>}
      {flash && <Flash tone={flash.tone}>{flash.text}</Flash>}

      <section id="candidates" className="card mb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold">
            Candidates <span className="font-normal text-slate-500">({candidates.length} applied)</span>
          </h2>
          <p className="text-sm text-slate-500">
            <span className={waiting ? "font-medium text-amber-700" : ""}>{waiting} waiting for review</span> · {approvedCount} approved to interview · {closed.length} not moving forward
          </p>
        </div>
        {candidates.length === 0 && <p className="px-5 py-6 text-sm text-slate-500">No one has applied yet. Add candidates on the Candidates page.</p>}
        <ul className="divide-y divide-slate-100">
          {active.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
              <div className="min-w-52 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {c.name} <CandidateStatusChip status={c.status} />
                </p>
                <p className="text-sm text-slate-500">
                  {zoneLabel(c.timeZone)} · applied {fmtDay(c.createdAt, org.timeZone)}
                </p>
              </div>
              <CandidateReview
                c={c}
                stages={c.stages}
                suggestedStageId={c.suggestedStageId}
                hiringManager={job.hiringManager?.name ?? null}
                openRequest={c.openRequest}
                returnTo={`/jobs/${job.id}`}
                zone={org.timeZone}
              />
            </li>
          ))}
        </ul>
        {closed.length > 0 && (
          <details className="border-t border-slate-100 px-5 py-3">
            <summary className="cursor-pointer text-sm text-slate-500">Not moving forward ({closed.length})</summary>
            <ul className="mt-2 divide-y divide-slate-100">
              {closed.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-slate-600">{c.name}</span>
                  <CandidateReview c={c} stages={c.stages} suggestedStageId={c.suggestedStageId} hiringManager={null} returnTo={`/jobs/${job.id}`} zone={org.timeZone} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <h2 className="mb-3 text-lg font-semibold">Interview plan</h2>

      <div className="space-y-6">
        {job.plan?.stages.map((stage, si) => (
          <section key={stage.id} className="card p-5">
            <h2 className="mb-1 font-semibold">Stage {si + 1}: {stage.name}</h2>
            <p className="mb-4 text-sm text-slate-500">
              {stage.sessions.length > 1 ? "Loop: sessions run back-to-back in this order." : "Single session."}
            </p>
            <ol className="mb-4 space-y-2">
              {stage.sessions.map((s, i) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-medium">{i + 1}. {s.name}</span>
                  <span className="text-slate-500">{s.durationMin} min</span>
                  <span className="text-slate-500">{s.interviewerCount > 1 ? `panel of ${s.interviewerCount}` : "1 interviewer"} · {s.requiredSkill ?? "any skill"}</span>
                  <span className="text-slate-500">buffer {s.bufferBeforeMin}/{s.bufferAfterMin} min</span>
                  <span className="text-slate-500">{s.mode === "video" ? "video" : `in person${s.room ? ` · ${s.room}` : ""}`}</span>
                  <form action={deleteSession} className="ml-auto">
                    <input type="hidden" name="jobId" value={job.id} />
                    <input type="hidden" name="sessionId" value={s.id} />
                    <button className="text-xs text-red-600 hover:underline">Remove</button>
                  </form>
                </li>
              ))}
            </ol>
            <details className="rounded-lg border border-dashed border-slate-300 p-3">
              <summary className="cursor-pointer text-sm font-medium text-brand-700">+ Add a session</summary>
              <form action={addSession} className="mt-3 grid gap-3 sm:grid-cols-4">
                <input type="hidden" name="jobId" value={job.id} />
                <input type="hidden" name="stageId" value={stage.id} />
                <div className="sm:col-span-2">
                  <label className="label">Name</label>
                  <input name="name" required className="input" placeholder="Behavioral" />
                </div>
                <div>
                  <label className="label">Minutes</label>
                  <input name="durationMin" type="number" defaultValue={60} min={10} className="input" />
                </div>
                <div>
                  <label className="label">Interviewers</label>
                  <input name="interviewerCount" type="number" defaultValue={1} min={1} max={6} className="input" />
                </div>
                <div>
                  <label className="label">Required skill</label>
                  <input name="requiredSkill" list="skills" className="input" placeholder="java" />
                </div>
                <div>
                  <label className="label">Buffer before</label>
                  <input name="bufferBeforeMin" type="number" defaultValue={0} min={0} className="input" />
                </div>
                <div>
                  <label className="label">Buffer after</label>
                  <input name="bufferAfterMin" type="number" defaultValue={0} min={0} className="input" />
                </div>
                <div>
                  <label className="label">Format</label>
                  <select name="mode" className="input">
                    <option value="video">Video</option>
                    <option value="in_person">In person</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="label">Room (in person)</label>
                  <input name="room" className="input" />
                </div>
                <button className="btn-primary self-end">Add session</button>
              </form>
            </details>
          </section>
        ))}
        <datalist id="skills">{skills.map((s) => <option key={s} value={s} />)}</datalist>

        <form action={addStage} className="card flex flex-wrap items-end gap-3 p-5">
          <input type="hidden" name="jobId" value={job.id} />
          <div className="flex-1">
            <label className="label" htmlFor="stage-name">New stage</label>
            <input id="stage-name" name="name" required className="input" placeholder="Final round" />
          </div>
          <button className="btn-secondary">Add stage</button>
        </form>
      </div>
    </>
  );
}
