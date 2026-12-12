// Time zone helpers. Everything is stored in UTC; these format it for a person.
import { DateTime } from "luxon";

export const COMMON_TIME_ZONES = [
  { zone: "America/Los_Angeles", label: "Los Angeles (Pacific)" },
  { zone: "America/Denver", label: "Denver (Mountain)" },
  { zone: "America/Chicago", label: "Chicago (Central)" },
  { zone: "America/New_York", label: "New York (Eastern)" },
  { zone: "America/Sao_Paulo", label: "São Paulo" },
  { zone: "Europe/London", label: "London" },
  { zone: "Europe/Berlin", label: "Berlin / Paris" },
  { zone: "Asia/Dubai", label: "Dubai" },
  { zone: "Asia/Kolkata", label: "India (Hyderabad, Bengaluru)" },
  { zone: "Asia/Singapore", label: "Singapore" },
  { zone: "Asia/Tokyo", label: "Tokyo" },
  { zone: "Australia/Sydney", label: "Sydney" },
  { zone: "UTC", label: "UTC" },
];

export function isValidZone(zone: string | undefined | null): zone is string {
  return !!zone && DateTime.local().setZone(zone).isValid;
}

export function toZone(date: Date | string, zone: string) {
  return DateTime.fromJSDate(new Date(date), { zone });
}

/** "Tue, Jan 12" */
export function fmtDay(date: Date | string, zone: string) {
  return toZone(date, zone).toFormat("ccc, LLL d");
}

/** "8:00 AM" */
export function fmtTime(date: Date | string, zone: string) {
  return toZone(date, zone).toFormat("h:mm a");
}

/** "8:00 AM – 10:45 AM EST" */
export function fmtRange(start: Date | string, end: Date | string, zone: string) {
  return `${fmtTime(start, zone)} – ${fmtTime(end, zone)} ${zoneAbbr(start, zone)}`;
}

/** "Tue, Jan 12 · 8:00 AM – 10:45 AM EST" */
export function fmtDayRange(start: Date | string, end: Date | string, zone: string) {
  return `${fmtDay(start, zone)} · ${fmtRange(start, end, zone)}`;
}

/** "EST", "IST", "BST", ... (falls back to "GMT+5:30" style when no common name exists) */
export function zoneAbbr(date: Date | string, zone: string) {
  const dt = toZone(date, zone);
  const us = dt.toFormat("ZZZZ");
  if (!/^GMT[+-]/.test(us)) return us;
  // US English only knows US abbreviations; try the local English variant.
  for (const locale of ["en-IN", "en-GB", "en-AU", "en-SG"]) {
    const alt = dt.setLocale(locale).toFormat("ZZZZ");
    if (!/^(GMT|UTC)[+-]/.test(alt)) return alt;
  }
  // No English locale has a short name for these; use the everyday one.
  const EVERYDAY: Record<string, string> = { "Asia/Tokyo": "JST", "Asia/Seoul": "KST", "Asia/Shanghai": "CST", "Asia/Hong_Kong": "HKT", "Asia/Manila": "PHT", "Asia/Jakarta": "WIB" };
  return EVERYDAY[zone] ?? us;
}

export function zoneLabel(zone: string) {
  return COMMON_TIME_ZONES.find((z) => z.zone === zone)?.label ?? zone.replace(/_/g, " ");
}

/** Start/end of this ISO week (Mon–Sun) in a zone, as UTC Dates. */
export function weekBounds(now: Date, zone: string) {
  const dt = DateTime.fromJSDate(now, { zone }).startOf("week");
  return { start: dt.toJSDate(), end: dt.plus({ weeks: 1 }).toJSDate() };
}

/** "Tue, Jan 12, 8:00 AM EST" */
export function fmtStamp(date: Date | string, zone: string) {
  return `${fmtDay(date, zone)}, ${fmtTime(date, zone)} ${zoneAbbr(date, zone)}`;
}
