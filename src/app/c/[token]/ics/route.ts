import { db } from "@/lib/db";

// Candidate's calendar file for their booked interview (the token is the key).
export async function GET(_req: Request, ctx: RouteContext<"/c/[token]/ics">) {
  const { token } = await ctx.params;
  const req = await db.scheduleRequest.findUnique({ where: { token }, include: { booking: true } });
  if (!req?.booking || req.status !== "booked") return new Response("Not found", { status: 404 });
  return new Response(req.booking.icsContent, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="interview.ics"` },
  });
}
