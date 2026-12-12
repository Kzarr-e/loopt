import Link from "next/link";
import { DateTime } from "luxon";
import type { WeekView } from "@/lib/availability/week";

const HOUR_PX = 40;

const KIND_STYLE = {
  busy: "bg-slate-300/90 text-slate-700",
  interview: "bg-violet-200 text-violet-900",
  loopt: "bg-brand-600 text-white hover:bg-brand-700",
  hold: "border border-dashed border-amber-500 bg-amber-100/90 text-amber-900 hover:bg-amber-200",
} as const;

const fmtMin = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  const mm = m % 60;
  const ampm = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return mm ? `${h12}:${String(mm).padStart(2, "0")} ${ampm}` : `${h12} ${ampm}`;
};
const hours = (min: number) => `${Math.round((min / 60) * 10) / 10}h`;

/** One interviewer's week: white = working hours, green = free, grey = busy, blue = Loopt interview, amber = held. */
export function WeekGrid({ view, zone, now, maxPerDay }: { view: WeekView; zone: string; now: Date; maxPerDay: number }) {
  const top = view.hourStart * 60;
  const height = (view.hourEnd - view.hourStart) * HOUR_PX;
  const y = (min: number) => ((min - top) / 60) * HOUR_PX;
  const nowLocal = DateTime.fromJSDate(now, { zone });
  const nowMin = nowLocal.hour * 60 + nowLocal.minute;

  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[760px] grid-cols-[52px_repeat(7,minmax(0,1fr))]">
        {/* Header row */}
        <div />
        {view.days.map((d) => (
          <div key={d.date} className={`border-b border-slate-200 px-2 pb-2 text-center ${d.isToday ? "text-brand-700" : ""}`}>
            <p className={`text-sm font-semibold ${d.isToday ? "" : "text-slate-700"}`}>{d.label}</p>
            <p className="text-xs text-slate-500">{d.work.length ? `${hours(d.freeMinutes)} free` : "Off"}</p>
            {d.interviews !== null && d.work.length > 0 && (
              <p className={`mt-0.5 text-[11px] font-medium ${d.dayFull ? "text-red-600" : "text-slate-400"}`}>
                {d.dayFull ? "Day full" : `${d.interviews}/${maxPerDay} interviews`}
              </p>
            )}
          </div>
        ))}

        {/* Hour labels */}
        <div className="relative" style={{ height }}>
          {Array.from({ length: view.hourEnd - view.hourStart }, (_, i) => (
            <span key={i} className="absolute right-2 -translate-y-1/2 text-[11px] text-slate-400" style={{ top: i * HOUR_PX }}>
              {i === 0 ? "" : fmtMin((view.hourStart + i) * 60)}
            </span>
          ))}
        </div>

        {/* Day columns */}
        {view.days.map((d) => (
          <div
            key={d.date}
            className="relative border-l border-slate-200"
            style={{
              height,
              backgroundImage: "repeating-linear-gradient(135deg, #f1f5f9 0 6px, #f8fafc 6px 12px)",
            }}
          >
            {/* hour lines */}
            {Array.from({ length: view.hourEnd - view.hourStart }, (_, i) => (
              <div key={i} className="absolute inset-x-0 border-t border-slate-200/70" style={{ top: i * HOUR_PX }} />
            ))}
            {/* working hours */}
            {d.work.map((w, i) => (
              <div key={`w${i}`} className="absolute inset-x-0 bg-white" style={{ top: y(w.startMin), height: y(w.endMin) - y(w.startMin) }} />
            ))}
            {/* free time */}
            {d.free.map((f, i) => (
              <div
                key={`f${i}`}
                title={`Free ${fmtMin(f.startMin)} – ${fmtMin(f.endMin)}`}
                className="absolute inset-x-1 rounded-md border-l-4 border-emerald-400 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700"
                style={{ top: y(f.startMin) + 1, height: Math.max(12, y(f.endMin) - y(f.startMin) - 2) }}
              >
                {f.endMin - f.startMin >= 45 && "Free"}
              </div>
            ))}
            {/* hour lines on top of fills, faint */}
            {Array.from({ length: view.hourEnd - view.hourStart }, (_, i) => (
              <div key={`l${i}`} className="pointer-events-none absolute inset-x-0 border-t border-slate-100/60" style={{ top: i * HOUR_PX }} />
            ))}
            {/* blocks */}
            {d.blocks.map((b, i) => {
              const h = Math.max(14, y(b.endMin) - y(b.startMin) - 2);
              const body = (
                <>
                  <span className="block truncate font-medium">{b.label}</span>
                  {h >= 30 && b.sub && <span className="block truncate opacity-80">{b.sub}</span>}
                  {h >= 44 && <span className="block truncate opacity-70">{`${fmtMin(b.startMin)} – ${fmtMin(b.endMin)}`}</span>}
                </>
              );
              const cls = `absolute inset-x-1 overflow-hidden rounded-md px-1.5 py-0.5 text-[11px] leading-tight shadow-sm ${KIND_STYLE[b.kind]}`;
              const style = { top: y(b.startMin) + 1, height: h };
              const title = `${b.label}${b.sub ? ` · ${b.sub}` : ""} · ${fmtMin(b.startMin)} – ${fmtMin(b.endMin)}`;
              return b.href ? (
                <Link key={i} href={b.href} className={cls} style={style} title={title}>
                  {body}
                </Link>
              ) : (
                <div key={i} className={cls} style={style} title={title}>
                  {body}
                </div>
              );
            })}
            {/* now line */}
            {d.isToday && nowMin >= top && nowMin <= view.hourEnd * 60 && (
              <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-red-500" style={{ top: y(nowMin) }}>
                <span className="absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-red-500" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function WeekLegend() {
  const item = (cls: string, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-3 w-3 rounded-sm ${cls}`} />
      {label}
    </span>
  );
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
      {item("border-l-4 border-emerald-400 bg-emerald-50", "Free")}
      {item("bg-slate-300", "Busy (calendar)")}
      {item("bg-violet-200", "Other interview")}
      {item("bg-brand-600", "Loopt interview")}
      {item("border border-dashed border-amber-500 bg-amber-100", "Held for a candidate")}
      {item("bg-[repeating-linear-gradient(135deg,#e2e8f0_0_3px,#f8fafc_3px_6px)]", "Outside working hours")}
    </div>
  );
}
