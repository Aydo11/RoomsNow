"use client";

import { clsx } from "@/lib/clsx";
import { stopDate, type RiskTarget, type Stop } from "@/lib/file-assurance/roadmap";

/**
 * The roadmap as pictures: a winding road with a dated stop per session and
 * numbered notes (manager checks, reviews, the goal), and a timeline of the
 * same dates. Click a stop to open that session's guide.
 */

const PER_ROW = 4, ROW = 170, W = 1000;
const NOTE = { flag: ["!", "#c98a00"], review: ["R", "#1666aa"], target: ["T", "#6e59a5"], goal: ["★", "#1f7a4d"] } as const;

function place(i: number) {
  const row = Math.floor(i / PER_ROW), col = i % PER_ROW;
  // Stops stay clear of the edges so the turns don't run into the titles.
  const x = 120 + (row % 2 ? PER_ROW - 1 - col : col) * 205;
  return { x, y: 80 + row * ROW, row };
}

/** Up to two short lines for a stop's title. */
function lines(t: string, max = 22) {
  const out: string[] = [];
  for (const w of t.split(/\s+/)) {
    const last = out.length - 1;
    if (last >= 0 && (out[last] + " " + w).length <= max) out[last] += ` ${w}`;
    else out.push(w);
  }
  return out.length > 2 ? [out[0], `${out[1].slice(0, max - 1)}…`] : out;
}

export function RouteMap({ stops, current, done, onPick }: { stops: Stop[]; current: number; done: Set<number>; onPick: (i: number) => void }) {
  const pts = [...stops.map((_, i) => place(i)), place(stops.length)];
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    // Turns go out past the stop's title, down, and back in.
    const ex = a.x + (a.row % 2 ? -95 : 95);
    d += b.row === a.row ? ` L ${b.x} ${b.y}` : ` L ${ex} ${a.y} L ${ex} ${b.y} L ${b.x} ${b.y}`;
  }
  const end = pts[pts.length - 1];
  const notes = stops.flatMap((s, i) => s.notes.filter((n) => n.kind !== "goal").map((n) => ({ ...n, i, s })));
  let k = 0;
  const numbered = stops.map((s) => s.notes.filter((n) => n.kind !== "goal").map((n) => ({ ...n, n: ++k })));

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${end.y + 80}`} className="w-full" role="group" aria-label="Route map: one dated stop for each session">
        <path d={d} fill="none" stroke="#3a4a5c" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
        <path d={d} fill="none" stroke="#ffc857" strokeWidth="2.5" strokeDasharray="12 10" className="rm-draw" />
        {stops.map((s, i) => {
          const { x, y } = pts[i];
          const on = i === current, ok = done.has(i);
          return (
            <g key={`${i}-${s.title}`} role="button" tabIndex={0} aria-label={`Week ${s.week}, ${stopDate(s.date)}: ${s.title}${ok ? ", done" : ""}`} aria-current={on ? "step" : undefined} className="rm-map-stop cursor-pointer" onClick={() => onPick(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(i))}>
              <text x={x} y={y - 36} textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--color-ink)">{stopDate(s.date)}</text>
              <circle cx={x} cy={y} r={on ? 26 : 22} fill={ok ? "#1f7a4d" : on ? "#ffc857" : "var(--color-paper-card)"} stroke={ok ? "#1f7a4d" : "#23303f"} strokeWidth="4" />
              <text x={x} y={y + 6} textAnchor="middle" fontSize="17" fontWeight="800" fill={ok ? "#fff" : "#1d2633"}>{ok ? "✓" : s.week}</text>
              {lines(s.title).map((l, j) => <text key={j} x={x} y={y + 46 + j * 17} textAnchor="middle" fontSize="14" fontWeight={on ? 700 : 500} fill="var(--color-ink-soft)">{l}</text>)}
              {numbered[i].map((n, j) => (
                <g key={n.n}>
                  <circle cx={x + 26 + j * 20} cy={y - 22} r="10" fill={NOTE[n.kind][1]} />
                  <text x={x + 26 + j * 20} y={y - 18} textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff">{n.n}</text>
                </g>
              ))}
            </g>
          );
        })}
        <circle cx={end.x} cy={end.y} r="24" fill="#23303f" />
        <text x={end.x} y={end.y + 8} textAnchor="middle" fontSize="22" fill="#ffc857">★</text>
        <text x={end.x} y={end.y + 48} textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--color-ink)">Goals</text>
      </svg>
      {notes.length > 0 && (
        <ol className="mt-2 grid gap-1.5 text-[13.5px] sm:grid-cols-2">
          {numbered.flatMap((ns, i) => ns.map((n) => (
            <li key={n.n} className="flex gap-2">
              <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: NOTE[n.kind][1] }}>{n.n}</span>
              <span><strong>Week {stops[i].week} · {stopDate(stops[i].date)}:</strong> {n.text}</span>
            </li>
          )))}
        </ol>
      )}
    </div>
  );
}

/** The same stops along a date line, with checks and reviews on their own rows. */
export function RouteTimeline({ stops }: { stops: Stop[] }) {
  if (!stops.length) return null;
  const t0 = stops[0].date.getTime(), span = Math.max(1, stops[stops.length - 1].date.getTime() - t0);
  const at = (d: Date) => `${4 + ((d.getTime() - t0) / span) * 92}%`;
  const rows = [
    { label: "Sessions", kind: null },
    { label: "Risk targets", kind: "target" },
    { label: "Manager checks", kind: "flag" },
    { label: "Reviews", kind: "review" },
  ] as const;
  const months: Date[] = [];
  for (let m = new Date(Date.UTC(stops[0].date.getUTCFullYear(), stops[0].date.getUTCMonth() + 1, 1, 12)); m.getTime() < t0 + span; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1, 12))) months.push(m);
  return (
    <div className="overflow-x-auto" role="img" aria-label={`Timeline from ${stopDate(stops[0].date)} to ${stopDate(stops[stops.length - 1].date)}: ${stops.map((s) => `week ${s.week} on ${stopDate(s.date)}`).join(", ")}.`}>
      <div className="min-w-[560px] space-y-2">
        <div className="relative ml-[120px] h-6 whitespace-nowrap text-[11.5px] font-semibold text-ink-faint">
          <span className="absolute left-[4%] -translate-x-1/2">{stopDate(stops[0].date)}</span>
          {months.map((m) => <span key={m.getTime()} className="absolute -translate-x-1/2 text-ink" style={{ left: at(m) }}>{m.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })}</span>)}
          <span className="absolute left-[96%] -translate-x-1/2">{stopDate(stops[stops.length - 1].date)}</span>
        </div>
        {rows.map((row) => (
          <div key={row.label} className="flex items-center">
            <span className="w-[120px] shrink-0 text-[12.5px] font-bold text-ink-soft">{row.label}</span>
            <div className="relative h-8 flex-1 rounded-pill bg-paper-sunk">
              {months.map((m) => <span key={m.getTime()} aria-hidden className="absolute inset-y-0 w-px bg-line" style={{ left: at(m) }} />)}
              {stops.map((s, i) => {
                const hit = row.kind ? s.notes.some((n) => n.kind === row.kind) : true;
                if (!hit) return null;
                return (
                  <span key={i} title={`Week ${s.week} · ${stopDate(s.date)}: ${row.kind ? s.notes.filter((n) => n.kind === row.kind).map((n) => n.text).join("; ") : s.title}`}
                    className={clsx("tool-rise absolute top-1/2 grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[11px] font-bold", row.kind === "flag" ? "bg-[#c98a00] text-white" : row.kind === "target" ? "bg-[#6e59a5] text-white" : row.kind === "review" ? "bg-[#1666aa] text-white" : "bg-[#23303f] text-[#ffc857]")}
                    style={{ left: at(s.date), animationDelay: `${i * 60}ms` }}>
                    {row.kind === "flag" ? "!" : row.kind === "target" ? "T" : row.kind === "review" ? "R" : s.week}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Each risk as a track along the route: where it is now, the sessions on it, and the target with its date. */
export function RiskTracks({ risks, stops }: { risks: RiskTarget[]; stops: Stop[] }) {
  if (!risks.length || !stops.length) return null;
  const n = stops.length;
  const pos = (week: number) => `${((Math.min(Math.max(week, 1), n) - 0.5) / n) * 100}%`;
  const dateOf = (week: number) => stops.find((s) => s.week === week)?.date;
  return (
    <ul className="space-y-4">
      {risks.map((r, i) => {
        const by = r.byWeek || n;
        const due = dateOf(by);
        return (
          <li key={`${r.risk}-${i}`} className="tool-rise" style={{ animationDelay: `${i * 80}ms` }}>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <strong className="text-[15px]">{r.risk}</strong>
              {r.score && <span className="rounded-pill bg-clay-light px-2 py-0.5 text-[11.5px] font-bold text-clay">Score {r.score}</span>}
              {r.source && <span className="text-[11.5px] text-ink-faint">{r.source}</span>}
            </div>
            <div className="mt-1 grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)_minmax(0,1fr)]">
              <p className="rounded-card bg-paper-sunk p-2 text-[13px]"><span className="block text-[11px] font-bold uppercase tracking-wide text-ink-faint">Now</span>{r.now || "Not recorded"}</p>
              <div className="relative h-10" aria-hidden>
                <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-pill bg-paper-sunk" />
                <span className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-pill bg-gradient-to-r from-clay to-[#6e59a5]" style={{ width: pos(by) }} />
                {r.weeks.filter((w) => w <= n).map((w) => <span key={w} className="absolute top-1/2 grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#23303f] text-[11px] font-bold text-[#ffc857]" style={{ left: pos(w) }}>{w}</span>)}
                <span className="absolute -top-1 -translate-x-1/2 text-[18px]" style={{ left: pos(by) }}>🏁</span>
              </div>
              <p className="rounded-card bg-[#6e59a5]/10 p-2 text-[13px]"><span className="block text-[11px] font-bold uppercase tracking-wide text-[#6e59a5]">Target{due ? ` · ${stopDate(due)}` : ""}</span>{r.target}</p>
            </div>
            {r.evidence && <p className="mt-1 text-[12.5px] text-ink-soft">📎 Keep as proof: {r.evidence}</p>}
          </li>
        );
      })}
    </ul>
  );
}
