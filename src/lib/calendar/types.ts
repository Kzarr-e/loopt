// One interface, three adapters (mock now; Google & Microsoft in Phase 3).
// Free/busy only ever returns start/end — never titles — so nothing private
// can leak to candidates by accident.

export interface BusyInterval {
  start: Date;
  end: Date;
}

export interface CreateEventInput {
  interviewerId: string;
  title: string;
  description: string;
  start: Date;
  end: Date;
  attendees: { email: string; name?: string }[];
  withVideo: boolean;
  bookingId: string;
}

export interface CreatedEvent {
  eventId: string;
  videoLink?: string;
}

/**
 * What Loopt can learn about a coworker from their company email address,
 * before they ever log in (like GoodTime: type an email, see availability).
 * Real providers get this from the company's Google Workspace / Microsoft 365
 * directory after a one-time admin connection. Free/busy only, never details.
 */
export interface CalendarLookup {
  /** True when this address has a calendar Loopt can read free/busy from. */
  found: boolean;
  provider: "mock" | "google" | "microsoft";
  name?: string;
  title?: string;
  /** The time zone their calendar is set to (IANA). */
  timeZone?: string;
  /** Working hours from their calendar settings, local "HH:mm". */
  workStart?: string;
  workEnd?: string;
  /** ISO weekdays, 1 = Monday ... 7 = Sunday. */
  workDays?: number[];
  /** Plain-English explanation for the coordinator. */
  message: string;
}

export interface CalendarProvider {
  readonly name: "mock" | "google" | "microsoft";
  /** Find a coworker's calendar by company email (free/busy access only). */
  lookup(email: string): Promise<CalendarLookup>;
  getFreeBusy(interviewerIds: string[], from: Date, to: Date): Promise<Map<string, BusyInterval[]>>;
  createEvent(input: CreateEventInput): Promise<CreatedEvent>;
  deleteEvent(interviewerId: string, eventId: string): Promise<void>;
}
