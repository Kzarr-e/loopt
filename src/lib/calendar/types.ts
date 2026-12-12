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

export interface CalendarProvider {
  readonly name: "mock" | "google" | "microsoft";
  getFreeBusy(interviewerIds: string[], from: Date, to: Date): Promise<Map<string, BusyInterval[]>>;
  createEvent(input: CreateEventInput): Promise<CreatedEvent>;
  deleteEvent(interviewerId: string, eventId: string): Promise<void>;
}
