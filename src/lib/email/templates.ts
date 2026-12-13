// Friendly, plain-text email copy. Times are always shown in the reader's own zone.
import { fmtDay, fmtDayRange, fmtTime, zoneAbbr, zoneLabel } from "../time";

type Sess = { name: string; start: Date; end: Date; people?: string[] };

const sig = "— The Acme Robotics recruiting team (sent with Loopt)";

export function candidateInviteEmail(p: { candidateName: string; jobTitle: string; stageName: string; link: string; optionCount: number; expiresAt: Date; zone: string }) {
  return {
    subject: `Pick a time for your ${p.stageName} — ${p.jobTitle}`,
    body: `Hi ${p.candidateName.split(" ")[0]},

Thanks for your interest in the ${p.jobTitle} role! We'd love to set up your ${p.stageName}.

We've found ${p.optionCount} times that work for the interview team. Please choose the one that suits you best:

${p.link}

These times are held for you until ${fmtDay(p.expiresAt, p.zone)} at ${fmtTime(p.expiresAt, p.zone)} ${zoneAbbr(p.expiresAt, p.zone)}. If none of them work, just tell us on that page and we'll find more.

${sig}`,
  };
}

export function candidateConfirmationEmail(p: { candidateName: string; jobTitle: string; stageName: string; sessions: Sess[]; zone: string; videoLink?: string | null; link: string }) {
  const lines = p.sessions.map((s) => `• ${s.name}: ${fmtDayRange(s.start, s.end, p.zone)}${s.people?.length ? ` — with ${s.people.join(", ")}` : ""}`).join("\n");
  return {
    subject: `Confirmed: your ${p.stageName} for ${p.jobTitle}`,
    body: `Hi ${p.candidateName.split(" ")[0]},

You're all set! Here are your interview details (times shown in ${zoneLabel(p.zone)}):

${lines}

${p.videoLink ? `Join by video: ${p.videoLink}\n\n` : ""}A calendar invite (.ics) is attached — open it to add everything to your calendar.

Need to make a change? Use your scheduling page: ${p.link}

Good luck — we're looking forward to meeting you!

${sig}`,
  };
}

export function interviewerInviteEmail(p: { interviewerName: string; candidateName: string; jobTitle: string; sessions: (Sess & { role: string })[]; zone: string; videoLink?: string | null }) {
  const lines = p.sessions.map((s) => `• ${s.name}${s.role === "shadow" ? " (you're shadowing)" : ""}: ${fmtDayRange(s.start, s.end, p.zone)}`).join("\n");
  return {
    subject: `Interview: ${p.candidateName} — ${p.jobTitle}`,
    body: `Hi ${p.interviewerName.split(" ")[0]},

You're interviewing ${p.candidateName} for ${p.jobTitle} (times in your zone, ${zoneLabel(p.zone)}):

${lines}

${p.videoLink ? `Video link: ${p.videoLink}\n` : ""}Resume: (link coming in Phase 2)

The event has been added to your calendar. If you can't make it, decline the invite and the coordinator will find a substitute.

${sig}`,
  };
}

export function coordinatorAttentionEmail(p: { candidateName: string; reason: string; note?: string | null; link: string }) {
  return {
    subject: `Needs attention: ${p.candidateName}`,
    body: `${p.reason}
${p.note ? `\nCandidate's message:\n"${p.note}"\n` : ""}
Open the request: ${p.link}`,
  };
}

export function hiringManagerReviewEmail(p: { managerName: string; candidateName: string; jobTitle: string; candidateZone: string; stageNames: string[]; link: string; askedBy: string }) {
  return {
    subject: `Approve ${p.candidateName} to interview? — ${p.jobTitle}`,
    body: `Hi ${p.managerName.split(" ")[0]},

${p.askedBy} would like your OK to move ${p.candidateName} forward for ${p.jobTitle} (they're in ${zoneLabel(p.candidateZone)}).

One click decides it — approve them for an interview stage (${p.stageNames.join(", ")}) or mark them as not moving forward:

${p.link}

Once you approve, the recruiting team schedules the interview. No login needed; the link is just for you.

${sig}`,
  };
}

export function coordinatorDecisionEmail(p: { managerName: string; candidateName: string; approved: boolean; stageName?: string | null; note?: string | null; link: string }) {
  return {
    subject: p.approved ? `${p.managerName} approved ${p.candidateName} for ${p.stageName}` : `${p.managerName}: ${p.candidateName} is not moving forward`,
    body: `${p.approved ? `${p.managerName} approved ${p.candidateName} for the ${p.stageName}. They now appear in New request — ready to schedule.` : `${p.managerName} decided ${p.candidateName} is not moving forward.`}
${p.note ? `\nNote from ${p.managerName.split(" ")[0]}:\n"${p.note}"\n` : ""}
${p.approved ? "Schedule now" : "Open"}: ${p.link}`,
  };
}
