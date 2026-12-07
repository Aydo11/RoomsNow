import Link from "next/link";
import { clsx } from "@/lib/clsx";
import { DOC_TOOLS } from "@/lib/file-assurance/doc-tools";

const TABS = [
  { href: "/provider/tools", label: "All tools" },
  { href: "/provider/file-assurance", label: "File Audit" },
  { href: "/provider/tools/roadmap", label: "Support Roadmap" },
  { href: "/provider/tools/forms", label: "Form Filler" },
  ...DOC_TOOLS.map((t) => ({ href: `/provider/tools/${t.slug}`, label: t.name })),
];

/** The Tools & audit switcher, above each tool's own page. */
export function ToolTabs({ active }: { active: string }) {
  return (
    <nav aria-label="Tools & audit" className="mb-5 flex flex-wrap gap-2">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined} className={clsx("rounded-pill px-3.5 py-1.5 text-[14px] font-semibold", active === t.href ? "bg-[#23303f] text-white" : "bg-paper-sunk text-ink-soft hover:text-ink")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
