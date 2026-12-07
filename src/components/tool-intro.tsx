import { clsx } from "@/lib/clsx";
import type { ToolGuide } from "@/lib/tool-guides";

/**
 * Each tool's animated demo, overview and guide. The demo is a looping CSS
 * animation (globals.css, .td-*): documents go in, the machine works, the
 * report builds line by line. Still for people who turn motion off.
 */

// Fixed colours: the demo card is light in both themes.
const TONE = { ok: ["✓", "bg-[#dbeafe] text-[#155e9a]"], gap: ["!", "bg-[#fdf0e3] text-[#8a4410]"], risk: ["▲", "bg-[#fde2d9] text-[#b4441b]"] } as const;

export function ToolDemo({ demo, compact = false }: { demo: ToolGuide["demo"]; compact?: boolean }) {
  return (
    <div role="img" aria-label={`Demo: ${demo.inputs.join(", ")} go in, and out comes ${demo.title}: ${demo.lines.map((l) => l.text).join("; ")}. ${demo.verdict}.`} className={clsx("relative grid grid-cols-[1fr_auto_1.25fr] items-center gap-3 overflow-hidden rounded-card bg-gradient-to-br from-[#2a3a4e] to-[#1a2330] text-white ring-1 ring-white/10", compact ? "p-3" : "p-4 sm:gap-5 sm:p-5")}>
      <span className="absolute left-3 top-2 rounded-pill bg-white/10 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#7cf2a5]">▶ Demo</span>
      <ul className={clsx("space-y-1.5", compact ? "mt-4" : "mt-5")}>
        {demo.inputs.map((d, i) => (
          <li key={d} className={clsx(`td-${i + 1}`, "flex items-center gap-1.5 truncate rounded-[8px] bg-white/10 px-2 py-1.5 text-[11.5px] font-semibold")}>
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-[#ffc857]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" /></svg>
            <span className="truncate">{d}</span>
          </li>
        ))}
      </ul>
      <div className="relative flex flex-col items-center gap-1.5">
        <span aria-hidden="true" className="td-fly absolute -left-8 top-3 h-3 w-3 rounded-[3px] bg-[#ffc857]" />
        <span aria-hidden="true" className={clsx("td-glow grid place-items-center rounded-full bg-[#ffc857] text-[#1d2633]", compact ? "h-11 w-11" : "h-14 w-14")}>
          <svg viewBox="0 0 24 24" className={clsx("td-spin", compact ? "h-6 w-6" : "h-7 w-7")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /><circle cx="12" cy="12" r="3" /></svg>
        </span>
        <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-white/70">{demo.machine}</span>
        <span className="h-1 w-14 overflow-hidden rounded-pill bg-white/15"><span className="td-scan block h-full rounded-pill bg-[#7cf2a5]" /></span>
      </div>
      <div className={clsx("rounded-[10px] bg-[#fdfdfb] text-[#1d2633]", compact ? "mt-4 p-2" : "mt-5 p-3")}>
        <p className="td-4 truncate text-[12px] font-bold">{demo.title}</p>
        <ul className="mt-1.5 space-y-1">
          {demo.lines.map((l, i) => (
            <li key={l.text} className={clsx(`td-${i + 4}`, "flex items-center gap-1.5 text-[11px] leading-tight")}>
              <span aria-hidden="true" className={clsx("grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px] font-bold", TONE[l.tone][1])}>{TONE[l.tone][0]}</span>
              <span className="truncate">{l.text}</span>
            </li>
          ))}
        </ul>
        <p className="td-7 mt-2 inline-block rounded-pill bg-[#23303f] px-2 py-0.5 text-[10.5px] font-bold text-[#ffc857]">{demo.verdict}</p>
      </div>
    </div>
  );
}

/** Overview, demo and guide at the top of a tool's page. The guide starts closed once someone has used the tool before. */
export function ToolIntro({ guide, price }: { guide: ToolGuide; price: string }) {
  return (
    <section className="tool-rise mb-5 grid items-start gap-5 lg:grid-cols-[1.1fr_1fr] print:hidden" aria-label="About this tool">
      <div className="flex flex-col gap-3">
        <p className="text-[15.5px] leading-relaxed text-ink">{guide.overview}</p>
        <div className="flex flex-wrap gap-2 text-[12.5px] font-semibold">
          <span className="rounded-pill bg-pine-light px-3 py-1 text-pine-dark">⏱ {guide.time}</span>
          <span className="rounded-pill bg-[#ffc857]/25 px-3 py-1 text-ink">◎ {price}</span>
          <span className="rounded-pill bg-paper-sunk px-3 py-1 text-ink-soft">🔒 Nothing about residents kept</span>
        </div>
        <details id="guide" className="group rounded-card border border-line bg-paper-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-[14.5px] font-semibold text-ink">
            <span>📘 How to use it: {guide.steps.length} steps</span>
            <span aria-hidden="true" className="text-ink-faint transition-transform group-open:rotate-180">▾</span>
          </summary>
          <ol className="space-y-3 px-4 pb-2">
            {guide.steps.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#ffc857] text-[13px] font-bold text-[#1d2633]">{i + 1}</span>
                <span>
                  <span className="block text-[14px] font-semibold text-ink">{s.title}</span>
                  <span className="block text-[13.5px] text-ink-soft">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
          <ul className="mx-4 mb-4 mt-2 space-y-1 rounded-card bg-paper-sunk p-3 text-[13px] text-ink-soft">
            {guide.tips.map((t) => <li key={t}>💡 {t}</li>)}
          </ul>
        </details>
      </div>
      <ToolDemo demo={guide.demo} />
    </section>
  );
}
