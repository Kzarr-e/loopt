import Link from "next/link";
import { db } from "@/lib/db";
import { computeOptions } from "@/lib/scheduling/service";
import { fmtDay, fmtRange, fmtTime, zoneAbbr, zoneLabel } from "@/lib/time";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { Flash, PageHeader } from "@/components/ui";
import { sendRequestAction } from "../actions";

export default async function NewRequestPage({ searchParams }: PageProps<"/requests/new">) {
  const sp = await searchParams;
  const candidateId = typeof sp.candidateId === "string" ? sp.candidateId : "";
  const days = Math.min(30, Math.max(3, Number(sp.days) || 14));
  const error = typeof sp.error === "string" ? sp.error : null;

  const org = await db.organization.findFirstOrThrow();
  // Only candidates a recruiter or hiring manager approved can be scheduled.
  const candidates = await db.candidate.findMany({
    where: { status: "approved", approvedStageId: { not: null } },
    include: { job: true, approvedStage: true, requests: { select: { id: true, stageId: true, status: true } } },
    orderBy: { name: "asc" },
  });
  const waitingForReview = await db.candidate.count({ where: { status: "applied" } });
  const candidate = candidates.find((c) => c.id === candidateId);
  const notApproved = candidateId && !candidate ? await db.candidate.findUnique({ where: { id: candidateId }, include: { job: true } }) : null;
  const stage = candidate?.approvedStageId
    ? await db.interviewStage.findUnique({ where: { id: candidate.approvedStageId }, include: { sessions: { orderBy: { order: "asc" } } } })
    : null;
  // The stage always comes from the approval (any stageId in the URL is ignored).
  const openFor = (c: (typeof candidates)[number]) =>
    c.requests.find((r) => r.stageId === c.approvedStageId && ["draft", "sent", "held", "booked", "reschedule_requested"].includes(r.status)) ?? null;
  const existing = candidate ? openFor(candidate) : null;
  const replacing = candidate ? candidate.requests.find((r) => r.stageId === candidate.approvedStageId && r.status === "needs_attention") : null;

  const found = candidate && stage && !existing ? await computeOptions({ candidateId: candidate.id, stageId: stage.id, days }) : null;
  const cz = candidate?.timeZone ?? org.timeZone;

  return (
    <>
      <PageHeader title="New schedule request" subtitle="Pick an approved candidate. Loopt finds times that work for every interviewer in the stage they were approved for." />
      {error && <Flash tone="error">{error}</Flash>}
      {notApproved && (
        <Flash tone="error">
          {notApproved.name} isn&apos;t approved to interview yet.{" "}
          <Link href={`/jobs/${notApproved.jobId}#candidates`} className="font-medium underline">
            Review them on {notApproved.job.title}
          </Link>
        </Flash>
      )}
      {existing && candidate && (
        <Flash tone="info">
          {candidate.name} already has a {stage?.name} request ({existing.status}).{" "}
          <Link href={`/requests/${existing.id}`} className="font-medium underline">
            Open it
          </Link>{" "}
          instead of sending another.
        </Flash>
      )}
      {replacing && !existing && <Flash tone="info">Sending new times will replace the earlier request that needed attention.</Flash>}

      <form className="card mb-6 grid gap-4 p-5 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end" method="get">
        <div>
          <label className="label" htmlFor="candidateId">Candidate</label>
          <AutoSubmitSelect id="candidateId" name="candidateId" defaultValue={candidate ? candidateId : ""} className="input">
            <option value="">{candidates.length ? "Choose an approved candidate…" : "No approved candidates yet"}</option>
            {candidates.map((c) => {
              const open = openFor(c);
              return (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.job.title} · {c.approvedStage?.name}
                  {open ? ` (already ${open.status})` : ""}
                </option>
              );
            })}
          </AutoSubmitSelect>
          <p className="mt-1 text-xs text-slate-500">
            Only candidates approved to interview are listed.{" "}
            {waitingForReview > 0 && (
              <Link href="/candidates?status=applied" className="font-medium text-amber-700 hover:underline">
                {waitingForReview} waiting for review →
              </Link>
            )}
          </p>
        </div>
        <div>
          <p className="label">Interview stage</p>
          <p className="input bg-slate-50 text-slate-700">{stage ? stage.name : "—"}</p>
          {candidate && <p className="mt-1 text-xs text-slate-500">Approved by {candidate.decidedBy ?? "—"}</p>}
        </div>
        <div>
          <label className="label" htmlFor="days">Search next</label>
          <AutoSubmitSelect id="days" name="days" defaultValue={String(days)} className="input">
            {[7, 14, 21, 30].map((d) => (
              <option key={d} value={d}>{d} days</option>
            ))}
          </AutoSubmitSelect>
        </div>
        <button className="btn-secondary">Find times</button>
      </form>

      {candidate && stage && (
        <div className="card mb-6 p-5">
          <p className="text-sm text-slate-500">
            <span className="font-medium text-slate-800">{candidate.name}</span> is in {zoneLabel(candidate.timeZone)} · {stage.name}:
          </p>
          <ol className="mt-2 flex flex-wrap gap-2 text-sm">
            {stage.sessions.map((s, i) => (
              <li key={s.id} className="rounded-lg bg-slate-100 px-3 py-1">
                {i + 1}. {s.name} · {s.durationMin} min · {s.interviewerCount}× {s.requiredSkill ?? "anyone"}
                {(s.bufferBeforeMin || s.bufferAfterMin) ? ` · buffer ${s.bufferBeforeMin}/${s.bufferAfterMin}m` : ""}
              </li>
            ))}
          </ol>
        </div>
      )}

      {found && (
        <form action={sendRequestAction}>
          <input type="hidden" name="candidateId" value={candidate!.id} />
          <input type="hidden" name="stageId" value={stage!.id} />
          {found.result.problems.map((p) => (
            <Flash key={p} tone={found.result.options.length ? "info" : "error"}>{p}</Flash>
          ))}
          {found.result.options.length > 0 && (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">
                  {found.result.options.length} best options{" "}
                  <span className="font-normal text-slate-500">
                    (from {found.result.totalFeasible} possible start times · shown in the candidate&apos;s time, {zoneAbbr(found.result.options[0].start, cz)})
                  </span>
                </h2>
              </div>
              <div className="space-y-3">
                {found.result.options.map((o) => (
                  <label key={o.start.toISOString()} className="card flex cursor-pointer gap-4 p-4 hover:border-brand-500 has-[:checked]:border-brand-500 has-[:checked]:ring-1 has-[:checked]:ring-brand-500">
                    <input type="checkbox" name="starts" value={o.start.toISOString()} defaultChecked className="mt-1 h-4 w-4 accent-brand-600" />
                    <div className="flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <p className="font-semibold">{fmtDay(o.start, cz)}</p>
                        <p className="text-slate-700">{fmtRange(o.start, o.end, cz)}</p>
                        <p className="text-xs text-slate-400">= {fmtDay(o.start, org.timeZone)} {fmtRange(o.start, o.end, org.timeZone)} (you)</p>
                        {!o.candidateFriendly && <span className="chip bg-amber-50 text-amber-700 ring-amber-200">outside candidate&apos;s 8am–8pm</span>}
                      </div>
                      <ul className="mt-2 grid gap-1 text-sm">
                        {o.sessions.map((s) => (
                          <li key={s.sessionId} className="flex flex-wrap gap-x-2 text-slate-600">
                            <span className="w-40 shrink-0 font-medium text-slate-800">{s.sessionName}</span>
                            <span className="w-32 shrink-0">{fmtTime(s.start, cz)}–{fmtTime(s.end, cz)}</span>
                            <span>
                              {s.interviewerIds.map((id) => (
                                <span key={id} className="mr-3">
                                  {found.names[id].name}{" "}
                                  <span className="text-xs text-slate-400">
                                    ({fmtTime(s.start, found.names[id].timeZone)} {zoneAbbr(s.start, found.names[id].timeZone)})
                                  </span>
                                </span>
                              ))}
                              {s.shadowIds.map((id) => (
                                <span key={id} className="mr-3 text-slate-500 italic">+ {found.names[id].name} (shadow)</span>
                              ))}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </label>
                ))}
              </div>
              <div className="sticky bottom-0 mt-6 flex items-center justify-between gap-4 border-t border-slate-200 bg-slate-50/95 py-4">
                <p className="text-sm text-slate-500">
                  Sending places a tentative hold on these times for {org.holdHours} hours and emails {candidate!.name} a private link.
                </p>
                <button className="btn-primary">Send to candidate →</button>
              </div>
            </>
          )}
        </form>
      )}

      {!candidate && (
        <p className="text-sm text-slate-500">
          Don&apos;t see someone? Only approved candidates are listed —{" "}
          <Link href="/candidates?status=applied" className="text-brand-600 underline">
            review candidates
          </Link>
          .
        </p>
      )}
    </>
  );
}
