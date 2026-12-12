import Link from "next/link";
import { db } from "@/lib/db";
import { knownSkillTags } from "@/lib/interviewers";
import { Flash, PageHeader } from "@/components/ui";
import { AddInterviewerForm } from "./add-form";
import { BulkAddForm } from "./bulk-form";

export default async function NewInterviewerPage({ searchParams }: PageProps<"/interviewers/new">) {
  const sp = await searchParams;
  const bulk = sp.mode === "bulk";
  const added = typeof sp.added === "string" ? sp.added : null;
  const [org, tags] = await Promise.all([db.organization.findFirstOrThrow(), knownSkillTags()]);

  const tab = (on: boolean) => `rounded-md px-3 py-1.5 text-sm font-medium ${on ? "bg-white shadow-sm" : "text-slate-500 hover:text-slate-800"}`;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Add interviewers"
        subtitle={
          <>
            Type a work email and Loopt finds their calendar, time zone and working hours.
            {org.emailDomain && (
              <>
                {" "}
                Works for anyone at <span className="font-medium">@{org.emailDomain}</span>.
              </>
            )}
          </>
        }
        action={
          <div className="flex rounded-lg bg-slate-100 p-1">
            <Link href="/interviewers/new" className={tab(!bulk)}>
              One person
            </Link>
            <Link href="/interviewers/new?mode=bulk" className={tab(bulk)}>
              Paste a list
            </Link>
          </div>
        }
      />
      {added && <Flash>✓ {added} added. Next one:</Flash>}
      {bulk ? (
        <BulkAddForm domain={org.emailDomain} />
      ) : (
        <AddInterviewerForm
          key={added ?? "first"}
          allTags={tags}
          domain={org.emailDomain}
          defaults={{ name: "", title: "", timeZone: org.timeZone, workStart: org.workStart, workEnd: org.workEnd, workDays: [1, 2, 3, 4, 5] }}
        />
      )}
      {org.emailDomain && !bulk && (
        <p className="mt-4 text-xs text-slate-400">
          Demo mode: try nina.patel@{org.emailDomain}, mei.tanaka@{org.emailDomain} or rahul.verma@{org.emailDomain}. Real Google / Microsoft calendars arrive in Phase 3.
        </p>
      )}
    </div>
  );
}
