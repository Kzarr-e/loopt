import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { COMMON_TIME_ZONES, isValidZone, zoneLabel } from "@/lib/time";
import { Flash, PageHeader } from "@/components/ui";
import { CandidateReview, CandidateStatusChip, reviewFlash } from "@/components/candidate-review";
import { CANDIDATE_STATUS_LABEL, CANDIDATE_STATUSES, reviewRows } from "@/lib/candidates";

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
  const filter = typeof sp.status === "string" && (CANDIDATE_STATUSES as readonly string[]).includes(sp.status) ? sp.status : null;
  const [all, jobs, org] = await Promise.all([reviewRows(), db.job.findMany({ orderBy: { title: "asc" } }), db.organization.findFirstOrThrow()]);
  const candidates = filter ? all.filter((c) => c.status === filter) : all;
  const count = (st: string) => all.filter((c) => c.status === st).length;
  const flash = reviewFlash(sp);
  const returnTo = filter ? `/candidates?status=${filter}` : "/candidates";
  const tab = (on: boolean) => `rounded-md px-3 py-1.5 text-sm font-medium ${on ? "bg-white shadow-sm" : "text-slate-500 hover:text-slate-800"}`;
  return (
    <>
      <PageHeader
        title="Candidates"
        subtitle="Everyone who applied. Approve a candidate for an interview stage to make them schedulable — only approved candidates appear in New request."
      />
      {sp.added && <Flash>Added {String(sp.added)}. They&apos;re waiting for review — approve them when they&apos;re ready to interview.</Flash>}
      {sp.error === "1" && <Flash tone="error">Please fill in name, a valid email, time zone and job.</Flash>}
      {flash && <Flash tone={flash.tone}>{flash.text}</Flash>}

      <div className="mb-4 inline-flex flex-wrap rounded-lg bg-slate-100 p-1">
        <Link href="/candidates" className={tab(!filter)}>
          All ({all.length})
        </Link>
        {CANDIDATE_STATUSES.map((st) => (
          <Link key={st} href={`/candidates?status=${st}`} className={tab(filter === st)}>
            {CANDIDATE_STATUS_LABEL[st]} ({count(st)})
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="card divide-y divide-slate-100">
          {candidates.length === 0 && <p className="px-4 py-6 text-sm text-slate-500">Nobody here.</p>}
          {candidates.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-48 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {c.name} <CandidateStatusChip status={c.status} />
                </p>
                <p className="text-sm text-slate-500">
                  <Link href={`/jobs/${c.jobId}#candidates`} className="hover:underline">
                    {c.job.title}
                  </Link>{" "}
                  · {zoneLabel(c.timeZone)}
                </p>
              </div>
              <CandidateReview
                c={c}
                stages={c.stages}
                suggestedStageId={c.suggestedStageId}
                hiringManager={c.job.hiringManager?.name ?? null}
                openRequest={c.openRequest}
                returnTo={returnTo}
                zone={org.timeZone}
              />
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
          <p className="text-xs text-slate-500">New candidates start as &ldquo;Waiting for review&rdquo;.</p>
        </form>
      </div>
    </>
  );
}
