// Types for the availability engine.
// The engine is pure: it takes plain data in and returns plain data out.
// It never touches the database or a real calendar, which makes it easy to test.

export interface Interval {
  start: Date;
  end: Date;
}

export type SkillLevel = "qualified" | "training";

export interface EngineInterviewer {
  id: string;
  name: string;
  /** IANA time zone, e.g. "America/New_York" or "Asia/Kolkata". */
  timeZone: string;
  /** Local working hours, "HH:mm". */
  workStart: string;
  workEnd: string;
  /** ISO weekdays they work: 1 = Monday ... 7 = Sunday. */
  workDays: number[];
  maxPerDay: number;
  maxPerWeek: number;
  active: boolean;
  skills: { tag: string; level: SkillLevel }[];
  /** Everything that blocks time: calendar events AND other candidates' holds. */
  busy: Interval[];
  /** Start times of interviews already on their calendar (count toward load limits). */
  interviews: Date[];
}

export interface EngineSession {
  id: string;
  name: string;
  durationMin: number;
  requiredSkill?: string | null;
  interviewerCount: number;
  /** Free time the interviewer needs before/after (protects their calendar). */
  bufferBeforeMin: number;
  bufferAfterMin: number;
  order: number;
}

export interface FindOptionsInput {
  sessions: EngineSession[];
  interviewers: EngineInterviewer[];
  searchStart: Date;
  searchEnd: Date;
  /** Granularity of start times. Default 30 minutes. */
  stepMinutes?: number;
  /** How many options to return. Default 8. */
  maxOptions?: number;
  /** Most options to offer on the same day. Default 2. */
  maxOptionsPerDay?: number;
  /** Minimum minutes between two options on the same day. Default 90. */
  minGapMinutes?: number;
  /** Add an in-training shadow when one is free. Default true. */
  includeShadows?: boolean;
  /** Candidate's zone: used to group options by the candidate's day and prefer friendly hours. */
  candidateTimeZone?: string;
  /** Hours we'd *prefer* for the candidate (soft, never blocks). Default 08:00–20:00. */
  candidatePreferredHours?: { start: string; end: string };
}

export interface SessionAssignment {
  sessionId: string;
  sessionName: string;
  start: Date;
  end: Date;
  interviewerIds: string[];
  shadowIds: string[];
}

export interface ScheduleOption {
  start: Date;
  end: Date;
  sessions: SessionAssignment[];
  /** True when the whole loop sits inside the candidate's preferred hours. */
  candidateFriendly: boolean;
}

export interface FindOptionsResult {
  options: ScheduleOption[];
  /** How many start times worked before we picked the best spread. */
  totalFeasible: number;
  /** Plain-English reasons when nothing (or little) is available. */
  problems: string[];
}
