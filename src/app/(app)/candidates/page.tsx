import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { COMMON_TIME_ZONES, isValidZone, zoneLabel } from "@/lib/time";
import { Flash, PageHeader, StatusBadge } from "@/components/ui";

async function addCandidate(formData: FormData) {
  "use server";
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const timeZone = String(formData.get("timeZone") ?? "");
  const jobId = String(formData.get("jobId") ?? "");
  if (!name || !email.includes("@") || !isValidZone(timeZone) || !jobId) redirect("/candidates?error=1");
  const c = await db.candidate.create({
    data: { name, email, timeZone, jobId, phone: String(formData.get("phone") ?? "").trim() || null },
  });
  await audit(user.email, "candidate.created", "Candidate", c.id, { name, timeZone });
  revalidatePath("/candidates");
  redirect(`/candidates?added=${encodeURIComponent(name)}`);
}

export default async function CandidatesPage({ searchParams }: PageProps<"/candidates">) {
  const sp = await searchParams;
  const [candidates, jobs] = await Promise.all([
    db.candidate.findMany({
      include: { job: true, requests: { orderBy: { updatedAt: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
    }),
    db.job.findMany({ orderBy: { title: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Candidates" subtitle="Candidates don't need an account — they get a private link." />
      {sp.added && <Flash>Added {String(sp.added)}.</Flash>}
      {sp.error && <Flash tone="error">Please fill in name, a valid email, time zone and job.</Flash>}

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="card divide-y divide-slate-100">
          {candidates.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
              <div className="min-w-48 flex-1">
                <p className="font-medium">{c.name}</p>
                <p className="text-sm text-slate-500">
                  {c.job.title} · {zoneLabel(c.timeZone)}
                </p>
              </div>
              {c.requests[0] ? (
                <Link href={`/requests/${c.requests[0].id}`}><StatusBadge status={c.requests[0].status} /></Link>
              ) : (
                <span className="text-xs text-slate-400">not scheduled</span>
              )}
              <Link href={`/requests/new?candidateId=${c.id}`} className="btn-secondary px-3 py-1.5">Schedule</Link>
            </div>
          ))}
        </div>

        <form action={addCandidate} className="card h-fit space-y-4 p-5">
          <h2 className="font-semibold">Add a candidate</h2>
          <div>
            <label className="label" htmlFor="name">Full name</label>
            <input id="name" name="name" required className="input" placeholder="Ravi Kumar" />
          </div>
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required className="input" placeholder="ravi@example.com" />
          </div>
          <div>
            <label className="label" htmlFor="phone">Phone (optional)</label>
            <input id="phone" name="phone" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="timeZone">Time zone</label>
            <select id="timeZone" name="timeZone" className="input" defaultValue="Asia/Kolkata">
              {COMMON_TIME_ZONES.map((z) => (
                <option key={z.zone} value={z.zone}>{z.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="jobId">Job</label>
            <select id="jobId" name="jobId" className="input">
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>{j.title}</option>
              ))}
            </select>
          </div>
          <button className="btn-primary w-full">Add candidate</button>
        </form>
      </div>
    </>
  );
}
