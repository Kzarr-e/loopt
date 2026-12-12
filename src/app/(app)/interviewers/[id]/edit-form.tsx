"use client";
import { useActionState } from "react";
import { InterviewerFields, type FieldValues } from "@/components/interviewer-fields";
import { updateInterviewerAction, type FormState } from "../actions";

export function EditInterviewerForm({
  id,
  initial,
  skills,
  allTags,
  limits,
}: {
  id: string;
  initial: FieldValues;
  skills: { tag: string; level: string }[];
  allTags: string[];
  limits: { perDay: number; perWeek: number };
}) {
  const [state, action, saving] = useActionState<FormState, FormData>(updateInterviewerAction, null);
  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="id" value={id} />
      {state?.errors && state.errors.length > 0 && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {state.errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}
      <InterviewerFields initial={initial} allTags={allTags} initialSkills={skills} limits={limits} />
      <div>
        <button className="btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
