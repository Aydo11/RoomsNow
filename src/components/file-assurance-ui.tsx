import Link from "next/link";
import { clsx } from "@/lib/clsx";
import type { FaRole } from "@/lib/file-assurance/access";

const TABS: { href: string; label: string; min: FaRole }[] = [
  { href: "/provider/file-assurance", label: "Overview", min: "MANAGER" },
  { href: "/provider/file-assurance/actions", label: "Actions", min: "WORKER" },
  { href: "/provider/file-assurance/files", label: "Files", min: "MANAGER" },
  { href: "/provider/file-assurance/credits", label: "Credits", min: "MANAGER" },
  { href: "/provider/file-assurance/settings", label: "Settings", min: "ADMIN" },
  { href: "/provider/file-assurance/audit", label: "Audit trail", min: "ADMIN" },
];
const RANK: Record<FaRole, number> = { WORKER: 0, MANAGER: 1, ADMIN: 2 };

export function FaTabs({ role, active }: { role: FaRole; active: string }) {
  return (
    <nav aria-label="File Audit" className="mb-5 flex flex-wrap gap-2">
      {TABS.filter((t) => RANK[role] >= RANK[t.min]).map((t) => (
        <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined} className={clsx("rounded-pill px-3.5 py-1.5 text-[14px] font-semibold", active === t.href ? "bg-pine text-white" : "bg-paper-sunk text-ink-soft hover:text-ink")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

const TONE: Record<string, string> = {
  MAJOR: "bg-clay-light text-clay",
  CRITICAL: "bg-clay-light text-clay",
  HIGH: "bg-caution-surface text-caution",
  MEDIUM: "bg-pine-light text-pine-dark",
  OK: "bg-positive-surface text-positive",
  Missing: "bg-clay-light text-clay",
  Unreliable: "bg-clay-light text-clay",
  Issues: "bg-caution-surface text-caution",
};
export function Pill({ value }: { value: string }) {
  return <span className={clsx("inline-flex rounded-pill px-2.5 py-0.5 text-[12px] font-bold tracking-wide", TONE[value] ?? "bg-paper-sunk text-ink-soft")}>{value}</span>;
}

export const AI_NOTE = "Checks are automatic and for manager review. They flag things to look into; they don't decide anything, and nothing in your records is changed.";
