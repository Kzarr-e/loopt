// Development email: instead of really sending, every email is saved to the
// Message table and shown on the Outbox page. Phase 3 swaps in Resend/SMTP.
import { db } from "../db";

export function replyAddress(requestId: string) {
  // Every request gets its own reply-to address so replies can be matched (Phase 2/3).
  return `reply+${requestId}@loopt.dev`;
}

export async function sendEmail(msg: {
  requestId?: string;
  toEmail: string;
  toName?: string;
  subject: string;
  body: string;
  icsContent?: string;
  createdBy?: "human" | "ai" | "system";
}) {
  const saved = await db.message.create({
    data: {
      requestId: msg.requestId,
      toEmail: msg.toEmail,
      toName: msg.toName,
      replyTo: msg.requestId ? replyAddress(msg.requestId) : null,
      subject: msg.subject,
      body: msg.body,
      icsContent: msg.icsContent,
      status: "sent",
      createdBy: msg.createdBy ?? "system",
    },
  });
  console.log(`[outbox] → ${msg.toEmail}: ${msg.subject}${msg.icsContent ? " (+ .ics)" : ""}`);
  return saved;
}
