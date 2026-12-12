import Link from "next/link";
import { notFound } from "next/navigation";
import { DateTime } from "luxon";
import { db } from "@/lib/db";
import { knownSkillTags, loadInterviewerWeek } from "@/lib/interviewers";
import { fmtStamp, isValidZone, zoneAbbr, zoneLabel } from "@/lib/time";
import { Flash, SkillChip } from "@/components/ui";
import { WeekGrid, WeekLegend } from "@/components/week-grid";
import { EditInterviewerForm } from "./edit-form";
import { setActiveAction } from "../actions";

export default async function InterviewerPage({ params, searchParams }: PageProps<"/interviewers/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const exists = await db.interviewer.findUnique({ where: { id }, select: { timeZone: true } });
  if (!exists) notFound();

  const org = await db.organization.findFirstOrThrow();
  const now = new Date();
  const mine = sp.view === "mine";
  const viewZone = mine && isValidZone(org.timeZone) ? org.timeZone : exists.timeZone;
  const weekParam = typeof sp.week === "string" ? DateTime.fromISO(sp.week, { zone: viewZone }) : null;
  const weekOf = weekParam?.isValid ? weekParam.toJSDate() : now;

  const [{ interviewer: iv, view, thisWeek, calendarError, holdCount }, tags] = await Promise.all([loadInterviewerWeek(id, weekOf, viewZone, now), knownSkillTags()]);

  const sameZone = iv.timeZone === org.timeZone;
  const qs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { week: typeof sp.week === "string" ? sp.week : null, view: mine ? "mine" : null, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return `/interviewers/${id}${s ? `?${s}` : ""}`;
  };
  const isThisWeek = view.weekStart === DateTime.fromJSDate(now, { zone: viewZone }).startOf("week").toISODate();
  const noCalendar = iv.calendarProvider === "none";
  const pct = Math.min(100, Math.round((thisWeek / iv.maxInterviewsPerWeek) * 100));
  const full = thisWeek >= iv.maxInterviewsPerWeek;

  return (
    <>
      <Link href="/interviewers" className="text-sm text-slate-500 hover:underline">
        ← Interviewers
      </Link>

      {sp.added === "calendar" && <Flash>✓ {iv.name} added. Loopt found their calendar — here&apos;s their week. They can be scheduled right away.</Flash>}
      {sp.added === "nocalendar" && (
        <Flash tone="info">{iv.name} added without a calendar. Loopt won&apos;t schedule them until their calendar is connected (Phase 3), so nobody gets double-booked.</Flash>
      )}
      {sp.saved && <Flash>✓ Saved.</Flash>}

      {/* Header */}
      <div className="mt-3 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">
            {iv.name}
            {!iv.active && <span className="chip bg-slate-100 text-slate-600 ring-slate-300">Inactive</span>}
            {noCalendar ? (
              <span className="chip bg-amber-50 text-amber-800 ring-amber-200">No calendar · not scheduled</span>
            ) : (
              <span className="chip bg-emerald-50 text-emerald-700 ring-emerald-200">● Calendar connected{iv.calendarProvider === "mock" ? " (demo)" : ""}</span>
            )}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {iv.title ? `${iv.title} · ` : ""}
            {iv.email}
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {iv.skills.length ? iv.skills.map((s) => <SkillChip key={s.id} tag={s.tag} level={s.level} />) : <span className="text-sm text-amber-700">No skills yet — add some below so Loopt can pick them.</span>}
          </div>
        </div>
        <form action={setActiveAction}>
          <input type="hidden" name="id" value={iv.id} />
          <input type="hidden" name="active" value={iv.active ? "0" : "1"} />
          <button className={iv.active ? "btn-secondary" : "btn-primary"}>{iv.active ? "Pause scheduling" : "Resume scheduling"}</button>
        </form>
      </div>

      {/* Stats */}
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Local time now" value={DateTime.fromJSDate(now, { zone: iv.timeZone }).toFormat("h:mm a")} sub={`${zoneLabel(iv.timeZone)} (${zoneAbbr(now, iv.timeZone)})`} />
        <Stat label="Working hours" value={`${iv.workStart}–${iv.workEnd}`} sub={dayList(iv.workDays)} />
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Interviews {isThisWeek ? "this week" : "that week"}</p>
          <p className={`mt-1 text-xl font-semibold ${full ? "text-red-600" : ""}`}>
            {thisWeek} of {iv.maxInterviewsPerWeek}
          </p>
          <div className="mt-2 h-1.5 rounded-full bg-slate-100">
            <div className={`h-1.5 rounded-full ${full ? "bg-red-500" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-500">max {iv.maxInterviewsPerDay} a day</p>
        </div>
        <Stat
          label="Free in working hours"
          value={`${Math.round((view.freeMinutes / 60) * 10) / 10}h of ${Math.round(view.workMinutes / 60)}h`}
          sub={view.nextFree ? `Next free hour: ${fmtStamp(view.nextFree.start, viewZone)}` : "No free hour left this week"}
        />
      </div>

      {/* Week */}
      <div className="card p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link href={qs({ week: view.prevWeek })} className="btn-secondary px-3 py-1.5" aria-label="Previous week">
              ‹
            </Link>
            <Link href={qs({ week: null })} className={`btn-secondary px-3 py-1.5 ${isThisWeek ? "pointer-events-none opacity-50" : ""}`}>
              This week
            </Link>
            <Link href={qs({ week: view.nextWeek })} className="btn-secondary px-3 py-1.5" aria-label="Next week">
              ›
            </Link>
            <h2 className="ml-2 font-semibold">
              {DateTime.fromISO(view.weekStart, { zone: viewZone }).toFormat("LLL d")} – {DateTime.fromISO(view.weekStart, { zone: viewZone }).plus({ days: 6 }).toFormat("LLL d, yyyy")}
            </h2>
          </div>
          {!sameZone && (
            <div className="flex rounded-lg bg-slate-100 p-1 text-sm">
              <Link href={qs({ view: null })} className={`rounded-md px-3 py-1 font-medium ${!mine ? "bg-white shadow-sm" : "text-slate-500"}`}>
                Their time ({zoneAbbr(now, iv.timeZone)})
              </Link>
              <Link href={qs({ view: "mine" })} className={`rounded-md px-3 py-1 font-medium ${mine ? "bg-white shadow-sm" : "text-slate-500"}`}>
                {org.name} time ({zoneAbbr(now, org.timeZone)})
              </Link>
            </div>
          )}
        </div>

        {noCalendar && (
          <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Loopt can&apos;t see this person&apos;s calendar, so it doesn&apos;t know when they&apos;re busy. The green time below is just their working hours.
          </p>
        )}
        {calendarError && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">Couldn&apos;t read the calendar: {calendarError}</p>}
        {holdCount > 0 && (
          <p className="mb-3 text-sm text-amber-800">
            {holdCount} slot{holdCount === 1 ? " is" : "s are"} on hold while candidates choose. Held time is blocked for other candidates and frees up if not picked.
          </p>
        )}

        <WeekGrid view={view} zone={viewZone} now={now} maxPerDay={iv.maxInterviewsPerDay} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <WeekLegend />
          <p className="text-xs text-slate-400">Calendar time shows only as busy — meeting titles stay private.</p>
        </div>
      </div>

      {/* Edit */}
      <details id="edit" className="card mt-6 p-5" open={sp.edit === "1" || iv.skills.length === 0}>
        <summary className="cursor-pointer font-semibold">Edit details & skills</summary>
        <div className="mt-5">
          <EditInterviewerForm
            id={iv.id}
            initial={{ name: iv.name, title: iv.title ?? "", timeZone: iv.timeZone, workStart: iv.workStart, workEnd: iv.workEnd, workDays: iv.workDays.split(",").map(Number) }}
            skills={iv.skills.map((s) => ({ tag: s.tag, level: s.level }))}
            allTags={tags}
            limits={{ perDay: iv.maxInterviewsPerDay, perWeek: iv.maxInterviewsPerWeek }}
          />
        </div>
      </details>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

function dayList(workDays: string) {
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const d = workDays.split(",").map(Number);
  if (d.join() === "1,2,3,4,5") return "Mon–Fri";
  return d.map((x) => names[x - 1]).join(", ");
}
