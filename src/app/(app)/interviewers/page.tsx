import { DateTime } from "luxon";
import { weeklyLoad } from "@/lib/scheduling/service";
import { zoneLabel } from "@/lib/time";
import { PageHeader, SkillChip } from "@/components/ui";

export default async function InterviewersPage() {
  const people = await weeklyLoad();
  const now = new Date();
  return (
    <>
      <PageHeader title="Interviewers" subtitle="Skills, working hours and how busy everyone is this week. Dashed skills = in training (shadow only)." />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Interviewer</th>
              <th className="px-4 py-3">Location & hours</th>
              <th className="px-4 py-3">Skills</th>
              <th className="px-4 py-3">This week</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {people.map((p) => {
              const pct = Math.min(100, Math.round((p.thisWeek / p.maxInterviewsPerWeek) * 100));
              const full = p.thisWeek >= p.maxInterviewsPerWeek;
              return (
                <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-slate-500">{p.title}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p>{zoneLabel(p.timeZone)}</p>
                    <p className="text-slate-500">
                      {p.workStart}–{p.workEnd} local · now {DateTime.fromJSDate(now, { zone: p.timeZone }).toFormat("h:mm a")}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {p.skills.map((s) => (
                        <SkillChip key={s.id} tag={s.tag} level={s.level} />
                      ))}
                    </div>
                  </td>
                  <td className="w-56 px-4 py-3">
                    <p className={full ? "font-medium text-red-600" : ""}>
                      {p.thisWeek} of {p.maxInterviewsPerWeek} interviews{full && " · full"}
                    </p>
                    <div className="mt-1 h-2 rounded-full bg-slate-100">
                      <div className={`h-2 rounded-full ${full ? "bg-red-500" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-slate-400">max {p.maxInterviewsPerDay}/day</p>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
