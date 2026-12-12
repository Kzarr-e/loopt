import { auth } from "@/auth";
import { db } from "@/lib/db";

// Download the calendar attachment of an Outbox email (coordinators only).
export async function GET(_req: Request, ctx: RouteContext<"/api/messages/[id]/ics">) {
  if (!(await auth())?.user) return new Response("Please sign in", { status: 401 });
  const { id } = await ctx.params;
  const m = await db.message.findUnique({ where: { id } });
  if (!m?.icsContent) return new Response("Not found", { status: 404 });
  return new Response(m.icsContent, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="interview.ics"` },
  });
}
