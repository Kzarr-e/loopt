"use client";
import Link from "next/link";
import { useActionState } from "react";
import { bulkAddAction, type BulkState } from "../actions";

/** Paste a list of emails (from Outlook, Gmail, a spreadsheet…) and add everyone at once. */
export function BulkAddForm({ domain }: { domain: string | null }) {
  const [result, action, saving] = useActionState<BulkState, FormData>(bulkAddAction, null);
  const example = domain ? `nina.patel@${domain}, Lucas Martin <lucas.martin@${domain}>\nmei.tanaka@${domain}` : "";
  return (
    <div className="grid gap-4">
      <form action={action} className="card grid gap-4 p-6">
        <div>
          <label className="label" htmlFor="emails">
            Paste emails
          </label>
          <textarea id="emails" name="emails" rows={6} required className="input font-mono" placeholder={example} />
          <p className="mt-1 text-xs text-slate-500">
            Any format works: one per line, commas, or copied straight from an email&apos;s To: line. Loopt adds everyone it finds in your company calendar with their own time
            zone and hours. Add skills after.
          </p>
        </div>
        <div>
          <button className="btn-primary" disabled={saving}>
            {saving ? "Adding…" : "Add everyone"}
          </button>
        </div>
      </form>

      {result && (
        <div className="card divide-y divide-slate-100">
          <p className="px-5 py-3 text-sm font-medium">
            Added {result.added.length} · Skipped {result.skipped.length}
          </p>
          {result.added.map((a) => (
            <div key={a.id} className="flex items-center justify-between px-5 py-3 text-sm">
              <span>
                <span className="mr-2 text-emerald-600">✓</span>
                {a.name} <span className="text-slate-500">{a.email}</span>
              </span>
              <Link href={`/interviewers/${a.id}?edit=1`} className="text-brand-700 hover:underline">
                Add skills →
              </Link>
            </div>
          ))}
          {result.skipped.map((s) => (
            <div key={s.email} className="px-5 py-3 text-sm">
              <span className="mr-2 text-amber-600">!</span>
              <span className="font-medium">{s.email}</span> — <span className="text-slate-600">{s.reason}</span>
              {s.suggestion && <span className="text-slate-600"> Did you mean {s.suggestion}?</span>}
              {s.existingId && (
                <Link href={`/interviewers/${s.existingId}`} className="ml-2 text-brand-700 hover:underline">
                  Open →
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
