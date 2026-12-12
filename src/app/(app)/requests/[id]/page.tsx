import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { candidateLink, parseOptions } from "@/lib/scheduling/service";
import { fmtDayRange, fmtRange, fmtStamp, zoneLabel } from "@/lib/time";
import { CopyButton } from "@/components/copy-button";
import { Flash, PageHeader, StatusBadge } from "@/components/ui";
import { cancelRequestAction } from "../actions";
import { DateTime } from "luxon";

export default async function RequestPage({ params, searchParams }: PageProps<"/requests/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const req = await db.scheduleRequest.findUnique({
    where: { id },
    include: {
      candidate: { include: { job: true } },
      stage: true,
      holds: true,
      messages: { orderBy: { createdAt: "asc" } },
      booking: { include: { sessions: { include: { session: true, interviewers: { include: { interviewer: true } } }, orderBy: { start: "asc" } } } },
    },
  });
  if (!req) notFound();
  const org = await db.organization.findFirstOrThrow();
  const logs = await db.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: "asc" } });
  const options = parseOptions(req.optionsJson);
  const interviewerIds = [...new Set(options.flatMap((o) => o.sessions.flatMap((s) => [...s.interviewerIds, ...s.shadowIds])))];
  const names = Object.fromEntries((await db.interviewer.findMany({ where: { id: { in: interviewerIds } } })).map((i) => [i.id, i.name]));
  const link = candidateLink(req.token);
  const cz = req.candidate.timeZone;
  const tz = org.timeZone;
  const activeHolds = req.holds.filter((h) => h.status === "active").length;

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/" className="text-slate-500 hover:text-slate-800">← Dashboard</Link>
      </p>
      <PageHeader
        title={req.candidate.name}
        subtitle={`${req.candidate.job.title} · ${req.stage.name} · candidate in ${zoneLabel(cz)}`}
        action={<StatusBadge status={req.status} />}
      />

      {sp.sent && (
        <Flash>
          Sent {String(sp.sent)} option(s) to {req.candidate.name}. Their email is in the <Link href="/outbox" className="underline">Outbox</Link>.
          {Number(sp.dropped) > 0 && ` ${String(sp.dropped)} time(s) were dropped because someone became busy.`}
        </Flash>
      )}

      {req.status === "needs_attention" && (
        <div className="card mb-6 border-red-200 bg-red-50/50 p-5">
          <p className="font-medium text-red-800">{req.attentionReason}</p>
          {req.candidateNote && (
            <blockquote className="mt-3 rounded-lg border-l-4 border-red-300 bg-white px-4 py-3 text-slate-700">“{req.candidateNote}”</blockquote>
          )}
          <Link href={`/requests/new?candidateId=${req.candidateId}&stageId=${req.stageId}`} className="btn-primary mt-4">
            Find new times →
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          {req.booking && (
            <section className="card p-5">
              <h2 className="mb-3 font-semibold">Booked interview</h2>
              <p className="mb-1 text-slate-700">{fmtDayRange(req.booking.start, req.booking.end, tz)} <span className="text-slate-400">(you)</span></p>
              <p className="mb-4 text-sm text-slate-500">Candidate sees: {fmtDayRange(req.booking.start, req.booking.end, cz)}</p>
              <ul className="space-y-2 text-sm">
                {req.booking.sessions.map((s) => (
                  <li key={s.id} className="rounded-lg bg-slate-50 px-3 py-2">
                    <p className="font-medium">{s.session.name} · {fmtRange(s.start, s.end, tz)}</p>
                    <p className="text-slate-600">
                      {s.interviewers.map((i) => `${i.interviewer.name}${i.role === "shadow" ? " (shadow)" : ""}`).join(", ")}
                    </p>
                    <p className="text-xs text-slate-400">Calendar events: {s.interviewers.map((i) => i.calendarEventId).join(", ")}</p>
                  </li>
                ))}
              </ul>
              {req.booking.videoLink && <p className="mt-3 text-sm">Video: <span className="font-mono text-brand-700">{req.booking.videoLink}</span></p>}
            </section>
          )}

          {options.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-1 font-semibold">Times offered</h2>
              <p className="mb-3 text-sm text-slate-500">
                {req.expiresAt && (req.status === "held" || req.status === "sent")
                  ? `${activeHolds} holds active · expire ${DateTime.fromJSDate(req.expiresAt).toRelative()} (${fmtStamp(req.expiresAt, tz)})`
                  : `Holds: ${req.holds.filter((h) => h.status === "converted").length} converted, ${req.holds.filter((h) => h.status === "released").length} released`}
              </p>
              <ul className="divide-y divide-slate-100 text-sm">
                {options.map((o) => {
                  const chosen = req.booking && new Date(o.start).getTime() === req.booking.start.getTime();
                  return (
                    <li key={o.index} className={`py-2 ${chosen ? "font-medium text-emerald-700" : "text-slate-700"}`}>
                      {chosen && "✓ "}
                      {fmtDayRange(o.start, o.end, tz)}
                      <span className="ml-2 text-xs text-slate-400">{o.sessions.map((s) => s.interviewerIds.map((i) => names[i]).join(" + ")).join(" → ")}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Emails</h2>
            {req.messages.length === 0 ? (
              <p className="text-sm text-slate-500">None yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {req.messages.map((m) => (
                  <li key={m.id} className="flex flex-wrap justify-between gap-2">
                    <Link href={`/outbox#${m.id}`} className="text-brand-700 hover:underline">{m.subject}</Link>
                    <span className="text-slate-400">→ {m.toName ?? m.toEmail}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-2 font-semibold">Candidate link</h2>
            <p className="mb-3 break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600">{link}</p>
            <div className="flex gap-2">
              <CopyButton text={link} />
              <a href={`/c/${req.token}`} target="_blank" className="btn-secondary px-3 py-1.5">Open as candidate ↗</a>
            </div>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Timeline</h2>
            <ol className="space-y-3 text-sm">
              {logs.map((l) => (
                <li key={l.id}>
                  <p className="font-medium text-slate-700">{l.action.replace(".", " · ").replace(/_/g, " ")}</p>
                  <p className="text-xs text-slate-400">{l.actor} · {fmtStamp(l.createdAt, tz)}</p>
                </li>
              ))}
            </ol>
          </section>

          {!["cancelled", "completed"].includes(req.status) && (
            <form action={cancelRequestAction}>
              <input type="hidden" name="requestId" value={req.id} />
              <button className="btn-danger w-full">{req.booking ? "Cancel interview" : "Cancel request"}</button>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
