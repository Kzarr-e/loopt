"use client";
import { useState, useSyncExternalStore } from "react";
import { DateTime } from "luxon";
import { COMMON_TIME_ZONES, zoneLabel } from "@/lib/time";
import { SkillPicker } from "./skill-picker";

export interface FieldValues {
  name: string;
  title: string;
  timeZone: string;
  workStart: string;
  workEnd: string;
  workDays: number[];
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
type Key = keyof FieldValues;

let ALL_ZONES: string[] | null = null;
function allZones() {
  if (!ALL_ZONES) {
    try {
      ALL_ZONES = Intl.supportedValuesOf("timeZone");
    } catch {
      ALL_ZONES = [];
    }
  }
  return ALL_ZONES;
}
const NO_ZONES: string[] = [];
const noop = () => () => {};
/** The full zone list differs between Node and browsers, so it's added after hydration. */
const useAllZones = () => useSyncExternalStore(noop, allZones, () => NO_ZONES);

/**
 * Name, title, time zone, hours, days, limits and skills.
 * `prefill` (with a changing `prefillKey`) fills in anything the coordinator
 * hasn't typed over yet — that's how the email lookup fills the form.
 */
export function InterviewerFields({
  initial,
  prefill,
  prefillKey,
  allTags,
  initialSkills,
  limits = { perDay: 2, perWeek: 5 },
}: {
  initial: FieldValues;
  prefill?: FieldValues | null;
  prefillKey?: string;
  allTags: string[];
  initialSkills?: { tag: string; level: string }[];
  limits?: { perDay: number; perWeek: number };
}) {
  const [v, setV] = useState<FieldValues>(initial);
  const everyZone = useAllZones();
  const [touched, setTouched] = useState<Set<Key>>(new Set());
  const [appliedKey, setAppliedKey] = useState<string | undefined>(prefillKey);

  // Apply a new lookup result during render (React's "adjust state on prop change" pattern).
  if (prefill && prefillKey !== appliedKey) {
    setAppliedKey(prefillKey);
    setV((cur) => {
      const next = { ...cur };
      for (const k of Object.keys(prefill) as Key[]) if (!touched.has(k)) (next[k] as unknown) = prefill[k];
      return next;
    });
  }

  const set = <K extends Key>(k: K, val: FieldValues[K]) => {
    setTouched((t) => new Set(t).add(k));
    setV((cur) => ({ ...cur, [k]: val }));
  };

  const zones = COMMON_TIME_ZONES.some((z) => z.zone === v.timeZone) ? COMMON_TIME_ZONES : [{ zone: v.timeZone, label: zoneLabel(v.timeZone) }, ...COMMON_TIME_ZONES];
  const nowThere = DateTime.now().setZone(v.timeZone);

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">
            Name
          </label>
          <input id="name" name="name" className="input" required value={v.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="title">
            Job title <span className="normal-case text-slate-400">(optional)</span>
          </label>
          <input id="title" name="title" className="input" value={v.title} onChange={(e) => set("title", e.target.value)} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <label className="label" htmlFor="timeZone">
            Time zone
          </label>
          <select id="timeZone" name="timeZone" className="input" value={v.timeZone} onChange={(e) => set("timeZone", e.target.value)}>
            <optgroup label="Common">
              {zones.map((z) => (
                <option key={z.zone} value={z.zone}>
                  {z.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="All time zones">
              {everyZone.map((z) => (
                <option key={`all-${z}`} value={z}>
                  {z.replace(/_/g, " ")}
                </option>
              ))}
            </optgroup>
          </select>
          {nowThere.isValid && <p suppressHydrationWarning className="mt-1 text-xs text-slate-500">It&apos;s {nowThere.toFormat("h:mm a, ccc")} there now</p>}
        </div>
        <div>
          <label className="label" htmlFor="workStart">
            Starts work
          </label>
          <input id="workStart" name="workStart" type="time" step={900} className="input" value={v.workStart} onChange={(e) => set("workStart", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="workEnd">
            Ends work
          </label>
          <input id="workEnd" name="workEnd" type="time" step={900} className="input" value={v.workEnd} onChange={(e) => set("workEnd", e.target.value)} />
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-6">
        <fieldset>
          <legend className="label">Works on</legend>
          <div className="flex gap-1">
            {DAYS.map((d, i) => {
              const day = i + 1;
              const on = v.workDays.includes(day);
              return (
                <label key={d} className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-sm font-medium ring-1 ring-inset ${on ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-500 ring-slate-300"}`}>
                  <input
                    type="checkbox"
                    name="workDays"
                    value={day}
                    checked={on}
                    onChange={() => set("workDays", on ? v.workDays.filter((x) => x !== day) : [...v.workDays, day].sort())}
                    className="sr-only"
                  />
                  {d}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div>
          <label className="label" htmlFor="maxInterviewsPerDay">
            Max per day
          </label>
          <input id="maxInterviewsPerDay" name="maxInterviewsPerDay" type="number" min={1} max={10} defaultValue={limits.perDay} className="input w-24" />
        </div>
        <div>
          <label className="label" htmlFor="maxInterviewsPerWeek">
            Max per week
          </label>
          <input id="maxInterviewsPerWeek" name="maxInterviewsPerWeek" type="number" min={1} max={40} defaultValue={limits.perWeek} className="input w-24" />
        </div>
      </div>

      <div>
        <p className="label">Can interview for</p>
        <SkillPicker allTags={allTags} initial={initialSkills} />
      </div>
    </div>
  );
}
