"use client";
import { useActionState, useMemo, useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { DateTime } from "luxon";
import { zoneAbbr } from "@/lib/time";
import { bookAction, noneWorkAction } from "./actions";

export interface PickerOption {
  index: number;
  start: string;
  end: string;
  sessions: { name: string; start: string; end: string }[];
}

const noopSubscribe = () => () => {};
function detectZone(): string | null {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && DateTime.local().setZone(tz).isValid ? tz : null;
}

const fmt = (iso: string, zone: string, f: string) => DateTime.fromISO(iso, { zone }).toFormat(f);

function Submit({ children, className }: { children: React.ReactNode; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending}>
      {pending ? "One moment…" : children}
    </button>
  );
}

export function Picker({ token, options, defaultZone, zones, expiresAt }: { token: string; options: PickerOption[]; defaultZone: string; zones: { zone: string; label: string }[]; expiresAt?: string }) {
  // Auto-detect the candidate's time zone from their device (null on the server).
  const detected = useSyncExternalStore(noopSubscribe, detectZone, () => null);
  const [picked, setZone] = useState<string | null>(null);
  const zone = picked ?? detected ?? defaultZone;
  const [selected, setSelected] = useState<number | null>(null);
  const [showNone, setShowNone] = useState(false);
  const [bookState, book] = useActionState(bookAction, undefined);
  const [noneState, sendNone] = useActionState(noneWorkAction, undefined);

  const zoneChoices = useMemo(() => {
    const list = [...zones];
    for (const z of [defaultZone, detected]) if (z && !list.some((x) => x.zone === z)) list.unshift({ zone: z, label: z.replace(/_/g, " ") });
    return list;
  }, [zones, defaultZone, detected]);

  const byDay = useMemo(() => {
    const map = new Map<string, PickerOption[]>();
    for (const o of options) {
      const day = fmt(o.start, zone, "cccc, LLLL d");
      map.set(day, [...(map.get(day) ?? []), o]);
    }
    return [...map.entries()];
  }, [options, zone]);

  const chosen = options.find((o) => o.index === selected);
  const abbr = options[0] ? zoneAbbr(options[0].start, zone) : "";

  return (
    <div className="pb-32">
      {expiresAt && (
        <p className="mb-6 text-sm text-slate-500">
          We&apos;re holding these times until {fmt(expiresAt, zone, "ccc, LLL d, h:mm a")} {zoneAbbr(expiresAt, zone)} ({DateTime.fromISO(expiresAt).toRelative()}).
        </p>
      )}
      <div className="mb-5 rounded-xl bg-slate-100 p-3">
        <label htmlFor="tz" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
          Times shown in your time zone
        </label>
        <select id="tz" value={zone} onChange={(e) => setZone(e.target.value)} className="input bg-white">
          {zoneChoices.map((z) => (
            <option key={z.zone} value={z.zone}>
              {z.label}
              {z.zone === detected ? " (detected)" : ""}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-6">
        {byDay.map(([day, list]) => (
          <section key={day}>
            <h2 className="mb-2 text-sm font-semibold text-slate-500">{day}</h2>
            <div className="grid gap-2">
              {list.map((o) => {
                const active = o.index === selected;
                return (
                  <button
                    key={o.index}
                    type="button"
                    onClick={() => setSelected(o.index)}
                    aria-pressed={active}
                    className={`w-full rounded-xl border px-4 py-3 text-left transition ${active ? "border-brand-600 bg-brand-50 ring-2 ring-brand-600" : "border-slate-200 bg-white hover:border-brand-500"}`}
                  >
                    <p className="text-lg font-semibold">
                      {fmt(o.start, zone, "h:mm a")} – {fmt(o.end, zone, "h:mm a")} <span className="text-sm font-normal text-slate-500">{abbr}</span>
                    </p>
                    {o.sessions.length > 1 && (
                      <ul className="mt-1 space-y-0.5 text-sm text-slate-600">
                        {o.sessions.map((s) => (
                          <li key={s.name}>
                            {fmt(s.start, zone, "h:mm a")} – {fmt(s.end, zone, "h:mm a")} · {s.name}
                          </li>
                        ))}
                      </ul>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-8 rounded-xl border border-dashed border-slate-300 p-4">
        {!showNone ? (
          <button type="button" onClick={() => setShowNone(true)} className="text-sm font-medium text-brand-700">
            None of these work for me →
          </button>
        ) : (
          <form action={sendNone} className="space-y-3">
            <input type="hidden" name="token" value={token} />
            <label htmlFor="note" className="block text-sm font-medium">When are you usually free? We&apos;ll find new times.</label>
            <textarea id="note" name="note" rows={3} className="input" placeholder="e.g. I'm free Tuesday after 3pm my time, or any morning next week" />
            {noneState?.error && <p className="text-sm text-red-600">{noneState.error}</p>}
            <div className="flex gap-2">
              <Submit className="btn-primary">Send to the recruiting team</Submit>
              <button type="button" onClick={() => setShowNone(false)} className="btn-secondary">Back</button>
            </div>
          </form>
        )}
      </div>

      {chosen && (
        <form action={book} className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
          <div className="mx-auto flex max-w-xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="optionIndex" value={chosen.index} />
            <input type="hidden" name="timeZone" value={zone} />
            <div>
              <p className="text-xs text-slate-500">Your choice</p>
              <p className="font-semibold">
                {fmt(chosen.start, zone, "ccc, LLL d")} · {fmt(chosen.start, zone, "h:mm a")} {abbr}
              </p>
              {bookState?.error && <p className="text-sm text-red-600">{bookState.error}</p>}
            </div>
            <Submit className="btn-primary w-full py-3 text-base sm:w-auto">Confirm this time</Submit>
          </div>
        </form>
      )}
    </div>
  );
}
