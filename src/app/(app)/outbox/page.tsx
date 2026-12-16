import Link from "next/link";
import { db } from "@/lib/db";
import { fmtStamp } from "@/lib/time";
import { Empty, PageHeader } from "@/components/ui";

export default async function OutboxPage() {
  const org = await db.organization.findFirstOrThrow();
  const messages = await db.message.findMany({ orderBy: { createdAt: "desc" }, include: { request: { include: { candidate: true } } } });
  return (
    <>
      <PageHeader title="Outbox" subtitle="Every email Loopt “sent”. In development nothing leaves your computer — emails land here instead." />
      {messages.length === 0 ? (
        <Empty title="No emails yet">Send a schedule request and the candidate&apos;s email will show up here.</Empty>
      ) : (
        <div className="space-y-4">
          {messages.map((m) => (
            <article key={m.id} id={m.id} className="card scroll-mt-24 p-5 target:ring-2 target:ring-brand-500">
              <header className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <p className="font-semibold">{m.subject}</p>
                  <p className="text-sm text-slate-500">
                    To: {m.toName ? `${m.toName} <${m.toEmail}>` : m.toEmail}
                    {m.replyTo && <span className="text-slate-400"> · Reply-to: {m.replyTo}</span>}
                  </p>
                </div>
                <div className="text-right text-xs text-slate-400">
                  <p>{fmtStamp(m.createdAt, org.timeZone)}</p>
                  <p>
                    {m.status} · by {m.createdBy}
                    {m.request && (
                      <>
                        {" · "}
                        <Link href={`/requests/${m.request.id}`} className="text-brand-600 hover:underline">{m.request.candidate.name}</Link>
                      </>
                    )}
                  </p>
                </div>
              </header>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700">
                <Linkified text={m.body} />
              </pre>
              {m.icsContent && (
                <a href={`/api/messages/${m.id}/ics`} className="btn-secondary mt-4 px-3 py-1.5">📅 invite.ics</a>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

/** Makes the links inside an email clickable, so you can act as the recipient while testing. */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer" className="break-all text-brand-600 underline">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}
