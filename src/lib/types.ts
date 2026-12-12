// Allowed values for string "status" fields (SQLite has no enums).

export const REQUEST_STATUSES = [
  "needs_attention",
  "draft",
  "sent",
  "held",
  "reschedule_requested",
  "booked",
  "completed",
  "cancelled",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const STATUS_LABEL: Record<RequestStatus, string> = {
  needs_attention: "Needs attention",
  draft: "Draft",
  sent: "Sent to candidate",
  held: "Waiting on candidate (times held)",
  reschedule_requested: "Reschedule requested",
  booked: "Booked",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const STATUS_STYLE: Record<RequestStatus, string> = {
  needs_attention: "bg-red-50 text-red-700 ring-red-200",
  draft: "bg-slate-100 text-slate-700 ring-slate-200",
  sent: "bg-sky-50 text-sky-700 ring-sky-200",
  held: "bg-amber-50 text-amber-800 ring-amber-200",
  reschedule_requested: "bg-orange-50 text-orange-700 ring-orange-200",
  booked: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  completed: "bg-slate-100 text-slate-600 ring-slate-200",
  cancelled: "bg-slate-100 text-slate-500 ring-slate-200",
};

/** What we store in ScheduleRequest.optionsJson (dates as ISO strings). */
export interface StoredOption {
  index: number;
  start: string;
  end: string;
  candidateFriendly: boolean;
  sessions: {
    sessionId: string;
    sessionName: string;
    start: string;
    end: string;
    interviewerIds: string[];
    shadowIds: string[];
  }[];
}
