import { GoogleCalendarProvider } from "./google";
import { MicrosoftCalendarProvider } from "./microsoft";
import { MockCalendarProvider } from "./mock";
import type { CalendarProvider } from "./types";

export type { CalendarProvider } from "./types";

/** The calendar backend chosen in .env.local (CALENDAR_PROVIDER). Defaults to mock. */
export function getCalendar(): CalendarProvider {
  switch (process.env.CALENDAR_PROVIDER) {
    case "google":
      return new GoogleCalendarProvider();
    case "microsoft":
      return new MicrosoftCalendarProvider();
    default:
      return new MockCalendarProvider();
  }
}
