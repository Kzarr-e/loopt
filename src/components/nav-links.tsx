"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/requests/new", label: "New request" },
  { href: "/candidates", label: "Candidates" },
  { href: "/interviewers", label: "Interviewers" },
  { href: "/jobs", label: "Jobs & plans" },
  { href: "/outbox", label: "Outbox" },
];

export function NavLinks({ attention }: { attention: number }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto text-sm">
      {LINKS.map((l) => {
        const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`relative whitespace-nowrap rounded-lg px-3 py-1.5 font-medium transition ${active ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {l.label}
            {l.href === "/" && attention > 0 && (
              <span className="ml-1.5 rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">{attention}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
