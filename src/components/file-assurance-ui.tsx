import Link from "next/link";
import { clsx } from "@/lib/clsx";
import type { FaRole } from "@/lib/file-assurance/access";

const TABS: { href: string; label: string; min: FaRole }[] = [
  { href: "/provider/file-assurance", label: "Overview", min: "MANAGER" },
  { href: "/provider/file-assurance/actions", label: "Actions", min: "WORKER" },
  { href: "/provider/file-assurance/roadmap", label: "Support roadmap", min: "WORKER" },
  { href: "/provider/file-assurance/guide", label: "How to use", min: "WORKER" },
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

/** What happens to uploaded records, in plain words. Keep it true to execute.ts and the DPIA. */
export function FaPrivacyNote({ compact = false }: { compact?: boolean }) {
  return (
    <section aria-label="Your data" className={clsx("rounded-card border border-line bg-paper-sunk/60 text-[13.5px] leading-relaxed text-ink-soft", compact ? "p-3" : "p-4")}>
      <p className="font-semibold text-ink">Your files are not stored, and your records are never shared.</p>
      <ul className="mt-1.5 list-disc space-y-1 pl-5">
        <li>Files are virus-scanned, read in memory and deleted as soon as the check finishes. They are never saved to disk or storage.</li>
        <li>RoomsNow keeps only the results: initials, dates, findings and your reports. Only people in your organisation with File Audit access can see them.</li>
        <li>We never sell, publish or share your records with councils, other providers or anyone else. You decide what you send.</li>
        {!compact && <li>For Mild and Intense, names are removed before the text goes to our AI supplier, Anthropic, which processes it for us and doesn&apos;t use it to train its models.</li>}
        {!compact && <li>You can delete all results at any time in Settings. Otherwise they&apos;re deleted automatically after your retention period.</li>}
      </ul>
      <p className="mt-2 text-[12.5px]">For the fullest check, upload each resident&apos;s support notes together with their risk assessment (STAR), support plan and needs assessment. Notes uploaded on their own are still checked, but risks and reviews can&apos;t be compared with what the notes say.</p>
      <p className="mt-2 text-[12.5px]">File Audit flags things for a manager to look into. It isn&apos;t legal or compliance advice and doesn&apos;t make decisions. Automatic checks and AI can be wrong, so check every finding against the original records before you act on it or send anything.</p>
    </section>
  );
}
