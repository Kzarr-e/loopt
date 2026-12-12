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
  const stageIdParam = typeof sp.stageId === "string" ? sp.stageId : "";
  const days = Math.min(30, Math.max(3, Number(sp.days) || 14));
  const error = typeof sp.error === "string" ? sp.error : null;

  const org = await db.organization.findFirstOrThrow();
  const candidates = await db.candidate.findMany({ include: { job: true }, orderBy: { name: "asc" } });
  const candidate = candidates.find((c) => c.id === candidateId);
  const stages = candidate
    ? await db.interviewStage.findMany({
        where: { plan: { jobId: candidate.jobId } },
        include: { sessions: { orderBy: { order: "asc" } } },
        orderBy: { order: "asc" },
      })
    : [];
  const stage = stages.find((s) => s.id === stageIdParam) ?? (candidate ? stages[0] : undefined);

  const found = candidate && stage ? await computeOptions({ candidateId: candidate.id, stageId: stage.id, days }) : null;
  const cz = candidate?.timeZone ?? org.timeZone;

  return (
    <>
      <PageHeader title="New schedule request" subtitle="Pick a candidate and a stage. Loopt finds times that work for every interviewer." />
      {error && <Flash tone="error">{error}</Flash>}

      <form className="card mb-6 grid gap-4 p-5 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end" method="get">
        <div>
          <label className="label" htmlFor="candidateId">Candidate</label>
          <AutoSubmitSelect id="candidateId" name="candidateId" defaultValue={candidateId} className="input">
            <option value="">Choose a candidate…</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.job.title}
              </option>
            ))}
          </AutoSubmitSelect>
        </div>
        <div>
          <label className="label" htmlFor="stageId">Interview stage</label>
          <AutoSubmitSelect id="stageId" name="stageId" defaultValue={stage?.id ?? ""} className="input" disabled={!candidate}>
            {!candidate && <option value="">Choose a candidate first</option>}
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.sessions.length} session{s.sessions.length === 1 ? "" : "s"})
              </option>
            ))}
          </AutoSubmitSelect>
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
          No candidate yet? <Link href="/candidates" className="text-brand-600 underline">Add one</Link>.
        </p>
      )}
    </>
  );
}
