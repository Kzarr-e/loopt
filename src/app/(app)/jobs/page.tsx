import Link from "next/link";
import { db } from "@/lib/db";
import { Flash, PageHeader } from "@/components/ui";
import { createJob } from "./actions";

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const sp = await searchParams;
  const [jobs, managers] = await Promise.all([
    db.job.findMany({
      include: { hiringManager: true, candidates: true, plan: { include: { stages: { include: { sessions: true }, orderBy: { order: "asc" } } } } },
      orderBy: { createdAt: "asc" },
    }),
    db.interviewer.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Jobs & interview plans" subtitle="Each job has a plan: stages (phone screen, onsite…) made of sessions (single interviews or panels)." />
      {sp.error && <Flash tone="error">Please give the job a title.</Flash>}
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          {jobs.map((j) => (
            <Link key={j.id} href={`/jobs/${j.id}`} className="card block p-5 hover:border-brand-500">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{j.title}</h2>
                <p className="text-sm text-slate-500">{j.candidates.length} candidate(s)</p>
              </div>
              <p className="text-sm text-slate-500">
                {j.department ?? "—"} · Hiring manager: {j.hiringManager?.name ?? "not set"}
              </p>
              <ol className="mt-3 flex flex-wrap gap-2 text-sm">
                {j.plan?.stages.map((s, i) => (
                  <li key={s.id} className="rounded-lg bg-slate-100 px-3 py-1">
                    {i + 1}. {s.name} <span className="text-slate-400">· {s.sessions.length} session(s)</span>
                  </li>
                ))}
                {!j.plan?.stages.length && <li className="text-slate-400">No stages yet</li>}
              </ol>
            </Link>
          ))}
        </div>
        <form action={createJob} className="card h-fit space-y-4 p-5">
          <h2 className="font-semibold">New job</h2>
          <div>
            <label className="label" htmlFor="title">Title</label>
            <input id="title" name="title" required className="input" placeholder="Frontend Engineer" />
          </div>
          <div>
            <label className="label" htmlFor="department">Department</label>
            <input id="department" name="department" className="input" placeholder="Engineering" />
          </div>
          <div>
            <label className="label" htmlFor="hiringManagerId">Hiring manager</label>
            <select id="hiringManagerId" name="hiringManagerId" className="input">
              <option value="">—</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
          <button className="btn-primary w-full">Create job & plan</button>
        </form>
      </div>
    </>
  );
}
