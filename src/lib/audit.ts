import { db } from "./db";

/** Record who did what. Every important action goes through here. */
export async function audit(actor: string, action: string, entityType: string, entityId: string, detail?: unknown) {
  await db.auditLog.create({
    data: {
      actor,
      action,
      entityType,
      entityId,
      detail: detail === undefined ? null : typeof detail === "string" ? detail : JSON.stringify(detail),
    },
  });
}
