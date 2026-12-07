import Link from "next/link";
import { clsx } from "@/lib/clsx";
import { TOOLS, TOOL_CATEGORIES, toolsIn, type ToolCategory } from "@/lib/file-assurance/tool-catalog";

const HUB = "/provider/tools";

/** One colour per job, used on icon tiles across the hub and switcher. */
export const CATEGORY_TONE: Record<ToolCategory, { tile: string; text: string }> = {
  check: { tile: "bg-[#8fd0ff] text-[#13233b]", text: "text-[#8fd0ff]" },
  write: { tile: "bg-[#ffc857] text-[#13233b]", text: "text-[#ffc857]" },
  plan: { tile: "bg-[#7cf2a5] text-[#13233b]", text: "text-[#7cf2a5]" },
};

export function ToolGlyph({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={clsx("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

const GRID = "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z";

/**
 * The Tools & audit switcher above each tool's page: a breadcrumb back to the
 * hub, then every tool grouped by job. Scrolls sideways on a phone.
 */
export function ToolTabs({ active }: { active: string }) {
  const current = TOOLS.find((t) => t.href === active);
  const chip = (href: string, label: string, icon: string, tone?: ToolCategory) => {
    const on = active === href;
    return (
      <Link
        key={href}
        href={href}
        aria-current={on ? "page" : undefined}
        className={clsx(
          "flex min-h-10 shrink-0 snap-start items-center gap-2 rounded-pill border py-1.5 pl-1.5 pr-3.5 text-[13.5px] font-semibold whitespace-nowrap transition-colors",
          on ? "border-[#1b2a44] bg-[#1b2a44] text-white shadow-raise" : "border-line bg-paper-card text-ink-soft hover:border-line-strong hover:text-ink",
        )}
      >
        <span className={clsx("grid h-7 w-7 place-items-center rounded-full", tone ? CATEGORY_TONE[tone].tile : "bg-paper-sunk text-ink", on && !tone && "bg-white/15 text-white")}>
          <ToolGlyph d={icon} className="h-4 w-4" />
        </span>
        {label}
      </Link>
    );
  };
  return (
    <nav aria-label="Tools & audit" className="mb-6 print:hidden">
      {current && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ol className="flex items-center gap-1.5 text-[13px] text-ink-faint">
          <li><Link href={HUB} className="font-semibold text-pine-dark hover:underline">Tools &amp; audit</Link></li>
          <li aria-hidden="true">›</li>
          <li className="text-ink-soft">{TOOL_CATEGORIES.find((c) => c.id === current.category)?.name}</li>
          <li aria-hidden="true">›</li>
          <li aria-current="page" className="font-semibold text-ink">{current.name}</li>
        </ol>
        <span className="rounded-pill bg-pine-light px-3 py-1 text-[12.5px] font-semibold text-pine-dark">Cost: {current.price}</span>
        </div>
      )}
      <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:flex-wrap lg:overflow-visible [&::-webkit-scrollbar]:hidden">
        {chip(HUB, "All tools", GRID)}
        {TOOL_CATEGORIES.map((c) => (
          <div key={c.id} role="group" aria-label={c.name} className="flex shrink-0 items-center gap-2">
            <span aria-hidden="true" className="ml-1 h-6 w-px bg-line-strong" />
            {toolsIn(c.id).map((t) => chip(t.href, t.name, t.icon, c.id))}
          </div>
        ))}
      </div>
    </nav>
  );
}

/** The "nothing is saved" promise, folded to one line until it's opened. */
export function ToolPrivacy({ title, caution, children }: { title: string; caution: string; children: React.ReactNode }) {
  return (
    <details className="group mb-5 rounded-card border border-line bg-paper-card text-[13.5px] leading-relaxed text-ink-soft print:hidden">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-positive-surface text-positive">
          <ToolGlyph d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6zM9 12l2 2 4-4" className="h-4.5 w-4.5" />
        </span>
        <span className="flex-1">
          <span className="block font-semibold text-ink">{title}</span>
          <span className="block text-[12.5px]">{caution}</span>
        </span>
        <span className="hidden text-[12.5px] font-semibold text-pine-dark group-open:hidden sm:inline">How we handle your files</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 text-ink-faint transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2"><path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </summary>
      <div className="space-y-1 border-t border-line px-4 pb-4 pt-3">{children}</div>
    </details>
  );
}
