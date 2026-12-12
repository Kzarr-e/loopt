"use client";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { EmailCheck } from "@/lib/interviewers";
import { InterviewerFields, type FieldValues } from "@/components/interviewer-fields";
import { checkEmailAction, createInterviewerAction, type FormState } from "../actions";

/**
 * Type a work email → Loopt looks it up in the company calendar and fills in
 * everything else. Usually: type email, tap a skill, press Enter.
 */
export function AddInterviewerForm({ allTags, defaults, domain }: { allTags: string[]; defaults: FieldValues; domain: string | null }) {
  const [state, formAction, saving] = useActionState<FormState, FormData>(createInterviewerAction, null);
  const [email, setEmail] = useState("");
  const [check, setCheck] = useState<EmailCheck | null>(null);
  const [checking, startCheck] = useTransition();
  const latest = useRef("");

  // Look the address up shortly after typing stops.
  useEffect(() => {
    const value = email.trim();
    latest.current = value;
    if (!value.includes("@")) return;
    const t = setTimeout(() => {
      startCheck(async () => {
        const r = await checkEmailAction(value);
        if (latest.current === value) setCheck(r);
      });
    }, 300);
    return () => clearTimeout(t);
  }, [email]);

  const current = check && check.email === email.trim().toLowerCase() ? check : null;
  const blocked = !current || current.status === "invalid" || current.status === "exists";

  return (
    <form action={formAction} className="card grid gap-6 p-6">
      {state?.errors && state.errors.length > 0 && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {state.errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}

      <div>
        <label className="label" htmlFor="email">
          Work email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoFocus
          autoComplete="off"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={domain ? `name@${domain}` : "name@company.com"}
          className="input py-3 text-base"
        />
        <EmailStatus check={current} checking={checking || (email.includes("@") && !current)} onPick={setEmail} />
      </div>

      <InterviewerFields
        initial={defaults}
        prefill={current && current.status !== "exists" ? current.defaults : null}
        prefillKey={current ? `${current.email}:${current.status}` : undefined}
        allTags={allTags}
      />

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
        <button className="btn-primary" disabled={blocked || saving}>
          {saving ? "Adding…" : current?.status === "not_found" ? "Add without calendar" : "Add interviewer"}
        </button>
        <button name="next" value="another" className="btn-secondary" disabled={blocked || saving}>
          Add & add another
        </button>
        <Link href="/interviewers" className="text-sm text-slate-500 hover:underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}

function EmailStatus({ check, checking, onPick }: { check: EmailCheck | null; checking: boolean; onPick: (email: string) => void }) {
  if (checking && !check) return <p className="mt-2 text-sm text-slate-500">Looking up calendar…</p>;
  if (!check) return <p className="mt-2 text-sm text-slate-500">Loopt looks the person up in your company calendar and fills in the rest.</p>;
  if (check.status === "found")
    return (
      <p className="mt-2 flex items-center gap-2 text-sm text-emerald-700">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-100 text-xs">✓</span>
        {check.message} Free/busy only — Loopt never sees meeting details.
      </p>
    );
  if (check.status === "exists")
    return (
      <p className="mt-2 text-sm text-slate-700">
        {check.message}{" "}
        <Link className="font-medium text-brand-700 hover:underline" href={`/interviewers/${check.existing!.id}`}>
          Open their page →
        </Link>
      </p>
    );
  if (check.status === "invalid") return <p className="mt-2 text-sm text-slate-500">{check.message}</p>;
  return (
    <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <p>{check.message}</p>
      {check.suggestion ? (
        <p className="mt-1">
          Did you mean{" "}
          <button type="button" className="font-semibold underline" onClick={() => onPick(check.suggestion!)}>
            {check.suggestion}
          </button>
          ?
        </p>
      ) : (
        <p className="mt-1 text-amber-800">You can still add them, but Loopt won&apos;t schedule them until a calendar is connected, so nobody gets double-booked.</p>
      )}
    </div>
  );
}
