import Link from "next/link";
import { db } from "@/lib/db";
import { REQUEST_STATUSES, STATUS_LABEL } from "@/lib/types";
import { fmtDayRange, zoneLabel } from "@/lib/time";
import { Empty, PageHeader, StatusBadge } from "@/components/ui";
import { DateTime } from "luxon";

export default async function Dashboard() {
  const org = await db.organization.findFirstOrThrow();
  const requests = await db.scheduleRequest.findMany({
    include: { candidate: { include: { job: true } }, stage: true, booking: true },
    orderBy: { updatedAt: "desc" },
  });

  const [review, approved] = await Promise.all([
    db.candidate.count({ where: { status: "applied" } }),
    db.candidate.findMany({ where: { status: "approved" }, select: { approvedStageId: true, requests: { select: { stageId: true, status: true } } } }),
  ]);
  // Approved, but no live request for that stage yet → the coordinator's to-do.
  const ready = approved.filter((c) => !c.requests.some((r) => r.stageId === c.approvedStageId && r.status !== "cancelled")).length;

  const now = new Date();
  const counts = {
    attention: requests.filter((r) => r.status === "needs_attention").length,
    waiting: requests.filter((r) => r.status === "held" || r.status === "sent").length,
    upcoming: requests.filter((r) => r.status === "booked" && r.booking && r.booking.start > now).length,
  };

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={`All schedule requests · times shown in ${zoneLabel(org.timeZone)}`}
        action={<Link href="/requests/new" className="btn-primary">+ New schedule request</Link>}
      />

      <div className="mb-8 grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Needs attention" value={counts.attention} tone={counts.attention ? "red" : "slate"} />
        <Stat label="Ready to schedule" value={ready} tone={ready ? "brand" : "slate"} href="/requests/new" hint="approved, no request yet" />
        <Stat label="Waiting for review" value={review} tone="amber" href="/candidates?status=applied" hint="applied, not approved yet" />
        <Stat label="Waiting on candidate" value={counts.waiting} tone="amber" />
        <Stat label="Upcoming interviews" value={counts.upcoming} tone="emerald" />
      </div>

      {requests.length === 0 ? (
        <Empty title="No schedule requests yet" href="/requests/new" cta="Create your first request">
          Pick a candidate and an interview stage. Loopt finds times that work for everyone and sends them to the candidate.
        </Empty>
      ) : (
        <div className="space-y-8">
          {REQUEST_STATUSES.map((status) => {
            const rows = requests.filter((r) => r.status === status);
            if (rows.length === 0) return null;
            return (
              <section key={status}>
                <h2 className={`mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide ${status === "needs_attention" ? "text-red-600" : "text-slate-500"}`}>
                  {STATUS_LABEL[status]} <span className="text-slate-400">({rows.length})</span>
                </h2>
                <div className="card divide-y divide-slate-100">
                  {rows.map((r) => (
                    <Link key={r.id} href={`/requests/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50">
                      <div className="min-w-48 flex-1">
                        <p className="font-medium">{r.candidate.name}</p>
                        <p className="text-sm text-slate-500">
                          {r.candidate.job.title} · {r.stage.name}
                        </p>
                      </div>
                      <div className="text-sm text-slate-600">
                        {r.status === "booked" && r.booking && fmtDayRange(r.booking.start, r.booking.end, org.timeZone)}
                        {(r.status === "held" || r.status === "sent") && r.expiresAt && (
                          <>Times held until {DateTime.fromJSDate(r.expiresAt).setZone(org.timeZone).toRelative()}</>
                        )}
                        {r.status === "needs_attention" && <span className="text-red-700">{r.attentionReason}</span>}
                      </div>
                      <StatusBadge status={r.status} />
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function Stat({ label, value, tone, href, hint }: { label: string; value: number; tone: "red" | "amber" | "emerald" | "slate" | "brand"; href?: string; hint?: string }) {
  const color = { red: "text-red-600", amber: "text-amber-600", emerald: "text-emerald-600", slate: "text-slate-700", brand: "text-brand-600" }[tone];
  const body = (
    <>
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-1 text-3xl font-semibold ${color}`}>{value}</p>
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="card block px-5 py-4 transition hover:border-brand-500">
      {body}
    </Link>
  ) : (
    <div className="card px-5 py-4">{body}</div>
  );
}
