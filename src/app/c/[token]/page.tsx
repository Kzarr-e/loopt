// The candidate's private scheduling page. Public (no login): the secret
// token in the URL is the key. Only shows free times — never anyone's calendar.
import type { Metadata } from "next";
import { getRequestByToken, parseOptions, releaseExpiredHolds } from "@/lib/scheduling/service";
import { COMMON_TIME_ZONES, fmtDay, fmtRange, zoneLabel } from "@/lib/time";
import { Picker, type PickerOption } from "./picker";
import { askNewTimesAction } from "./actions";

export const metadata: Metadata = { title: "Pick your interview time", robots: { index: false } };

function Shell({ children, company = "Acme Robotics" }: { children: React.ReactNode; company?: string }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-3 text-sm font-semibold">
          <span className="grid h-6 w-6 place-items-center rounded-md bg-brand-600 text-xs text-white">{company[0]}</span>
          {company} <span className="font-normal text-slate-400">· interview scheduling</span>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-6">{children}</main>
    </div>
  );
}

export default async function CandidatePage({ params, searchParams }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  await releaseExpiredHolds();
  const req = await getRequestByToken(token);

  if (!req) {
    return (
      <Shell>
        <h1 className="text-xl font-semibold">This link isn&apos;t valid</h1>
        <p className="mt-2 text-slate-600">Please check the link in your email, or reply to it and the recruiting team will help.</p>
      </Shell>
    );
  }

  const first = req.candidate.name.split(" ")[0];
  const zone = req.candidate.timeZone;

  if (req.status === "booked" && req.booking) {
    const b = req.booking;
    return (
      <Shell>
        <div className="mb-6 rounded-2xl bg-emerald-50 p-5 text-emerald-900">
          <p className="text-3xl">🎉</p>
          <h1 className="mt-2 text-xl font-semibold">{sp.booked ? `You're booked, ${first}!` : `Your interview is confirmed, ${first}`}</h1>
          <p className="mt-1 text-sm">A confirmation email with a calendar invite is on its way.</p>
        </div>
        <section className="card p-5">
          <p className="text-sm text-slate-500">{req.candidate.job.title} · {req.stage.name}</p>
          <p className="mt-1 text-lg font-semibold">{fmtDay(b.start, zone)}</p>
          <p className="text-slate-700">{fmtRange(b.start, b.end, zone)}</p>
          <p className="mb-4 text-xs text-slate-400">Shown in {zoneLabel(zone)}</p>
          <ul className="space-y-2 border-t border-slate-100 pt-4 text-sm">
            {b.sessions.map((s) => (
              <li key={s.id}>
                <p className="font-medium">{s.session.name} · {fmtRange(s.start, s.end, zone)}</p>
                <p className="text-slate-500">
                  with {s.interviewers.filter((i) => i.role === "interviewer").map((i) => `${i.interviewer.name}${i.interviewer.title ? ` (${i.interviewer.title})` : ""}`).join(", ")}
                </p>
              </li>
            ))}
          </ul>
          {b.videoLink && (
            <p className="mt-4 text-sm">
              Join by video: <span className="break-all font-mono text-brand-700">{b.videoLink}</span>
            </p>
          )}
          <a href={`/c/${token}/ics`} className="btn-primary mt-5 w-full">📅 Add to my calendar</a>
        </section>
        <p className="mt-6 text-center text-sm text-slate-500">Need to reschedule? Just reply to your confirmation email.</p>
      </Shell>
    );
  }

  if (req.status === "cancelled") {
    return (
      <Shell>
        <h1 className="text-xl font-semibold">This interview request was cancelled</h1>
        <p className="mt-2 text-slate-600">If you think this is a mistake, please reply to the email you received.</p>
      </Shell>
    );
  }

  if (req.status === "needs_attention" && req.attentionReason?.startsWith("Times expired")) {
    return (
      <Shell>
        <h1 className="text-xl font-semibold">These times have expired</h1>
        <p className="mt-2 text-slate-600">
          Sorry {first} — we could only hold those times for a little while. Ask for new times and the recruiting team will send fresh options.
        </p>
        <form action={askNewTimesAction} className="card mt-6 space-y-3 p-5">
          <input type="hidden" name="token" value={token} />
          <label htmlFor="note" className="block text-sm font-medium">Anything we should know? (optional)</label>
          <textarea id="note" name="note" rows={3} className="input" placeholder="e.g. mornings work best for me" />
          <button className="btn-primary w-full py-3">Ask for new times</button>
        </form>
      </Shell>
    );
  }

  if (req.status === "needs_attention" || req.status === "reschedule_requested") {
    return (
      <Shell>
        <h1 className="text-xl font-semibold">Thanks, {first} — we got your message</h1>
        <p className="mt-2 text-slate-600">The recruiting team will send you new times soon.</p>
        {req.candidateNote && <blockquote className="mt-4 rounded-lg border-l-4 border-brand-500 bg-white px-4 py-3 text-slate-700">“{req.candidateNote}”</blockquote>}
      </Shell>
    );
  }

  // Waiting for the candidate to pick (held / sent)
  const options: PickerOption[] = parseOptions(req.optionsJson).map((o) => ({
    index: o.index,
    start: o.start,
    end: o.end,
    // Only times and session names go to the browser — no interviewer details.
    sessions: o.sessions.map((s) => ({ name: s.sessionName, start: s.start, end: s.end })),
  }));
  const mins = Math.round((new Date(options[0]?.end ?? 0).getTime() - new Date(options[0]?.start ?? 0).getTime()) / 60000);

  return (
    <Shell>
      <h1 className="text-2xl font-semibold tracking-tight">Hi {first}, pick a time 👋</h1>
      <p className="mb-1 mt-2 text-slate-600">
        For your <strong>{req.stage.name}</strong> for <strong>{req.candidate.job.title}</strong>
        {req.stage.sessions.length > 1 ? ` — ${req.stage.sessions.length} back-to-back conversations, about ${Math.round(mins / 15) / 4} hours total.` : ` — ${mins} minutes.`}
      </p>
      <Picker token={token} options={options} defaultZone={zone} zones={COMMON_TIME_ZONES} expiresAt={req.expiresAt?.toISOString()} />
    </Shell>
  );
}
