import Link from "next/link";
import { clsx } from "@/lib/clsx";

/**
 * A dashboard menu link. `group` puts it under a small heading (items in the
 * same group should sit next to each other); `also` lists other pages that
 * count as this item, for one menu entry that covers several tabbed pages.
 */
export type NavItem = { href: string; label: string; badge?: number; group?: string; also?: string[]; icon?: NavIcon };

/** Small line icons for menu links (24px grid, stroked). */
const ICONS = {
  home: "M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10",
  audit: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 14l2 2 4-4",
  advert: "M4 5h16v14H4zM4 9h16M8 13h5",
  story: "M5 4h14v16l-7-4-7 4z",
  bed: "M3 18v-8m18 8v-5a3 3 0 0 0-3-3H8v8M3 14h18M6 10a1.5 1.5 0 1 0 0-.01",
  inbox: "M4 13h4l2 3h4l2-3h4M5 5h14l1 8v6H4v-6z",
  referral: "M16 4h4v4M20 4l-7 7M10 5H5v14h14v-5",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  share: "M17 8a3 3 0 1 0-3-3M7 15a3 3 0 1 0 0-.01M17 22a3 3 0 1 0 0-.01M9.6 13.5l4.8-7M9.6 16.5l4.8 3",
  star: "m12 4 2.4 5 5.6.8-4 3.9 1 5.5-5-2.7-5 2.7 1-5.5-4-3.9 5.6-.8z",
  chat: "M4 5h16v11H9l-5 4z",
  people: "M9 11a3.5 3.5 0 1 0 0-.01M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 3.5 6",
  tools: "M14.5 6.5a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z",
  card: "M3 6h18v12H3zM3 10h18M7 15h4",
  sparkle: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
  megaphone: "M3 10v4h3l7 4V6L6 10zM17 9a4 4 0 0 1 0 6",
  badge: "M12 3l2.5 2 3.2-.3.8 3.1 2.5 2-1.6 2.8.6 3.2-3.1.9-1.9 2.6-3-1.4-3 1.4-1.9-2.6-3.1-.9.6-3.2L2.9 9.8l2.5-2 .8-3.1 3.2.3zM9 12l2 2 4-4",
  shield: "M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6zM9 12l2 2 4-4",
  bolt: "M13 3 5 14h6l-1 7 8-11h-6z",
  chart: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  gift: "M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-3-5-3-5-1s3 1 5 1c2 0 5 1 5-1s-3-2-5 1",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-1-3-2.2.3-1.5-1.5L16.6 4l-3-1-1 2h-1.2l-1-2-3 1 .3 2.2L6.2 7.7 4 7.4l-1 3 2 1v1.2l-2 1 1 3 2.2-.3 1.5 1.5-.3 2.2 3 1 1-2h1.2l1 2 3-1-.3-2.2 1.5-1.5 2.2.3 1-3-2-1z",
} as const;
export type NavIcon = keyof typeof ICONS;
const NavGlyph = ({ name }: { name: NavIcon }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[name]} /></svg>
);

type NavGroup = { name?: string; items: NavItem[] };

function groupNav(nav: NavItem[]): NavGroup[] {
  const groups: NavGroup[] = [];
  for (const item of nav) {
    const last = groups[groups.length - 1];
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }
  return groups;
}

export function DashboardShell({
  title,
  subtitle,
  nav,
  active,
  action,
  children,
  wide,
}: {
  title: string;
  subtitle?: string;
  nav: NavItem[];
  active: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Use more of a wide screen. Grouped (admin) menus default to wide. */
  wide?: boolean;
}) {
  const isActive = (item: NavItem) => item.href === active || Boolean(item.also?.includes(active));
  const activeItem = nav.find(isActive);
  const groups = groupNav(nav);

  const link = (item: NavItem) => {
    const current = isActive(item);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={current ? "page" : undefined}
          className={clsx(
            "flex min-h-11 items-center justify-between gap-2 rounded-[10px] px-3.5 py-2.5 text-[14px] leading-tight sm:text-[15px] lg:min-h-10 lg:py-2 lg:whitespace-nowrap",
            current ? "bg-ink text-white" : "text-ink-soft hover:bg-paper-sunk hover:text-ink",
          )}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            {item.icon && <NavGlyph name={item.icon} />}
            <span className="truncate">{item.label}</span>
          </span>
          {item.badge ? (
            <span
              className={clsx(
                "rounded-pill px-1.5 py-0.5 text-[11px] font-semibold",
                current ? "bg-white/20 text-white" : "bg-pine-light text-pine-dark",
              )}
            >
              {item.badge}
            </span>
          ) : null}
        </Link>
      </li>
    );
  };

  const heading = (name: string, extra = "") => (
    <li key={`h-${name}`} aria-hidden="true" className={clsx("px-3.5 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint first:pt-1", extra)}>
      {name}
    </li>
  );

  // Named groups fold away so a long menu stays short: the group holding the
  // current page starts open, and a closed group shows its badges added up.
  const folding = (group: NavGroup, key: string) => {
    const open = group.items.some(isActive);
    const total = group.items.reduce((sum, item) => sum + (item.badge ?? 0), 0);
    return (
      <li key={key}>
        <details open={open} className="group/nav">
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-[10px] px-3.5 py-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-faint hover:bg-paper-sunk hover:text-ink [&::-webkit-details-marker]:hidden">
            <span>{group.name}</span>
            <span className="flex items-center gap-1.5">
              {total > 0 && <span className="rounded-pill bg-clay/15 px-1.5 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-clay group-open/nav:hidden">{total}</span>}
              <svg aria-hidden="true" viewBox="0 0 20 20" className="h-3.5 w-3.5 transition-transform group-open/nav:rotate-180" fill="none" stroke="currentColor" strokeWidth="2"><path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
          </summary>
          <ul className="mb-1 space-y-0.5 pl-1">{group.items.map(link)}</ul>
        </details>
      </li>
    );
  };
  const desktopLinks = groups.flatMap((group, i) => (group.name ? [folding(group, `g-${i}`)] : group.items.map(link)));
  const mobileLinks = groups.flatMap((group) => [...(group.name ? [heading(group.name, "col-span-2")] : []), ...group.items.map(link)]);

  return (
    <div className={clsx("shell grid min-w-0 gap-5 py-4 sm:py-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 lg:py-8", (wide ?? nav.some((item) => item.group)) && "xl:max-w-[1440px] 2xl:max-w-[1680px] 2xl:grid-cols-[240px_minmax(0,1fr)]")}>
      <nav aria-label="Dashboard" className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <details className="group lg:hidden">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between rounded-[12px] border border-line bg-white px-4 py-3 font-semibold text-ink shadow-raise marker:hidden">
            <span className="min-w-0 truncate">{activeItem?.label ?? "Dashboard"}</span>
            <span className="ml-3 flex shrink-0 items-center gap-2 text-[13px] font-medium text-pine-dark">
              Menu
              <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </summary>
          <ul className="mt-2 grid grid-cols-2 gap-1 rounded-[12px] border border-line bg-white p-2 shadow-raise">
            {mobileLinks}
          </ul>
        </details>
        <ul className="hidden space-y-0.5 lg:block">{desktopLinks}</ul>
      </nav>

      <div className="min-w-0">
        <header className="mb-5 flex min-w-0 flex-wrap items-start justify-between gap-3 sm:mb-6 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-[24px] leading-tight sm:text-[28px]">{title}</h1>
            {subtitle && <p className="mt-1 max-w-[65ch] text-[14px] leading-relaxed text-ink-soft sm:text-[15px]">{subtitle}</p>}
          </div>
          {action && (
            <div className="w-full sm:w-auto [&_a]:w-full [&_button]:w-full sm:[&_a]:w-auto sm:[&_button]:w-auto">
              {action}
            </div>
          )}
        </header>
        {children}
      </div>
    </div>
  );
}

export function StatCard({ label, value, hint, compact = false, className }: { label: string; value: string | number; hint?: string; compact?: boolean; className?: string }) {
  return (
    <div className={clsx("card min-w-0", compact ? "p-3.5" : "p-4 sm:p-5", className)}>
      <p className="text-[13px] text-ink-faint">{label}</p>
      <p className={clsx("mt-1 wrap-break-word font-display leading-none", compact ? "text-[22px] sm:text-[24px]" : "text-[25px] sm:text-[30px]")}>{value}</p>
      {hint && <p className={clsx("text-[13px] text-ink-soft", compact ? "mt-1" : "mt-2")}>{hint}</p>}
    </div>
  );
}

export function MetricBar({ label, value, total, tone = "bg-pine" }: { label: string; value: number; total: number; tone?: string }) {
  const width = total > 0 ? Math.max(3, Math.round((value / total) * 100)) : 0;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-4 text-[13px]">
        <span className="text-ink-soft">{label}</span><span className="font-semibold text-ink">{value}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-paper-sunk" aria-hidden="true">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export function DataTable({
  head,
  children,
  compact = false,
}: {
  head: string[];
  children: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div className="max-w-full min-w-0">
      <p className="mb-2 text-[12px] text-ink-faint sm:hidden">Swipe sideways to see all columns</p>
      <div className="card max-w-full overflow-x-auto overscroll-x-contain">
        <table className={clsx("w-full min-w-[640px] text-left", compact ? "text-[13px] [&_td]:px-3 [&_td]:py-2 [&_td_.btn]:min-h-8 [&_td_.btn]:px-2.5 [&_td_.btn]:py-1 [&_td_.btn]:text-[13px]" : "text-[14px]")}>
          <thead className="border-b border-line text-[13px] text-ink-faint">
            <tr>
              {head.map((cell) => (
                <th key={cell} scope="col" className={clsx("font-medium", compact ? "px-3 py-2" : "px-4 py-3")}>{cell}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">{children}</tbody>
        </table>
      </div>
    </div>
  );
}
