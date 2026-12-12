"use client";
import { useState } from "react";

type Level = "qualified" | "training";

/**
 * One click per skill: tap a chip to make it a skill, tap again for
 * "shadow" (in training), tap a third time to remove it.
 * Sends repeated `skill` form fields like "java:qualified".
 */
export function SkillPicker({ allTags, initial = [] }: { allTags: string[]; initial?: { tag: string; level: string }[] }) {
  const [skills, setSkills] = useState<Map<string, Level>>(() => new Map(initial.map((s) => [s.tag, s.level === "training" ? "training" : "qualified"])));
  const [extra, setExtra] = useState<string[]>([]);
  const [draft, setDraft] = useState("");

  const tags = [...new Set([...allTags, ...initial.map((s) => s.tag), ...extra])].sort();

  const cycle = (tag: string) =>
    setSkills((prev) => {
      const next = new Map(prev);
      const cur = next.get(tag);
      if (!cur) next.set(tag, "qualified");
      else if (cur === "qualified") next.set(tag, "training");
      else next.delete(tag);
      return next;
    });

  const addDraft = () => {
    const tag = draft
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9+#.-]/g, "");
    if (!tag) return;
    setExtra((e) => [...e, tag]);
    setSkills((prev) => new Map(prev).set(tag, "qualified"));
    setDraft("");
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => {
          const level = skills.get(tag);
          const style =
            level === "qualified"
              ? "bg-brand-600 text-white ring-brand-600"
              : level === "training"
                ? "bg-white text-brand-700 ring-brand-500 [border-style:dashed] ring-2"
                : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50";
          return (
            <button
              key={tag}
              type="button"
              onClick={() => cycle(tag)}
              aria-pressed={!!level}
              title={level === "qualified" ? "Click for shadow (in training)" : level === "training" ? "Click to remove" : "Click to add"}
              className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset transition ${style}`}
            >
              {level === "qualified" && "✓ "}
              {tag}
              {level === "training" && " · shadow"}
            </button>
          );
        })}
        <span className="inline-flex items-center gap-1">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addDraft();
              }
            }}
            placeholder="+ new skill"
            className="w-28 rounded-full border border-dashed border-slate-300 px-3 py-1 text-sm outline-none focus:border-brand-500"
            aria-label="New skill"
          />
        </span>
      </div>
      <p className="mt-2 text-xs text-slate-500">Click once = can interview · twice = shadow only (in training) · three times = remove.</p>
      {[...skills].map(([tag, level]) => (
        <input key={tag} type="hidden" name="skill" value={`${tag}:${level}`} />
      ))}
    </div>
  );
}
