import Link from "next/link";
import { STATUS_LABEL, STATUS_STYLE, type RequestStatus } from "@/lib/types";

export function StatusBadge({ status }: { status: string }) {
  const s = status as RequestStatus;
  return <span className={`chip ${STATUS_STYLE[s] ?? STATUS_STYLE.draft}`}>{STATUS_LABEL[s] ?? status}</span>;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ title, children, href, cta }: { title: string; children?: React.ReactNode; href?: string; cta?: string }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-md text-sm text-slate-500">{children}</p>}
      {href && cta && (
        <Link href={href} className="btn-primary mt-2">
          {cta}
        </Link>
      )}
    </div>
  );
}

export function SkillChip({ tag, level }: { tag: string; level: string }) {
  return level === "training" ? (
    <span className="chip bg-white text-slate-500 ring-slate-300 [border-style:dashed]" title="In training (shadows only)">
      {tag} · shadow
    </span>
  ) : (
    <span className="chip bg-brand-50 text-brand-700 ring-brand-100">{tag}</span>
  );
}

export function Flash({ children, tone = "success" }: { children: React.ReactNode; tone?: "success" | "error" | "info" }) {
  const styles = {
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    error: "border-red-200 bg-red-50 text-red-800",
    info: "border-sky-200 bg-sky-50 text-sky-800",
  };
  return <div className={`mb-4 rounded-lg border px-4 py-3 text-sm ${styles[tone]}`}>{children}</div>;
}
