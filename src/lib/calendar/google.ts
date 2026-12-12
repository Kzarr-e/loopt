// Phase 3: Google Calendar (freeBusy.query + events.insert with Meet links).
import type { CalendarProvider } from "./types";

const notYet = () => {
  throw new Error("Google Calendar is coming in Phase 3. Set CALENDAR_PROVIDER=mock for now.");
};

export class GoogleCalendarProvider implements CalendarProvider {
  readonly name = "google" as const;
  lookup = notYet;
  getFreeBusy = notYet;
  createEvent = notYet;
  deleteEvent = notYet;
}
