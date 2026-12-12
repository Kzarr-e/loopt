// Phase 3: Microsoft 365 / Outlook via Microsoft Graph (getSchedule + events with Teams links).
import type { CalendarProvider } from "./types";

const notYet = () => {
  throw new Error("Microsoft calendars are coming in Phase 3. Set CALENDAR_PROVIDER=mock for now.");
};

export class MicrosoftCalendarProvider implements CalendarProvider {
  readonly name = "microsoft" as const;
  lookup = notYet;
  getFreeBusy = notYet;
  createEvent = notYet;
  deleteEvent = notYet;
}
