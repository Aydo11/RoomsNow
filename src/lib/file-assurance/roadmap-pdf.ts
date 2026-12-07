import { A4, PdfDoc, hex, textWidth } from "../pdf";
import { C, bullets, heading } from "../pro-pack-pdf";
import type { Roadmap } from "./roadmap";

/** The take-to-a-visit PDF. Built on request from the worker's page; nothing is kept. */

const RED = hex("#B42318"), AMBER = hex("#B54708");
const clean = (s: string) => [...(s ?? "")].map((ch) => (ch.charCodeAt(0) <= 126 || "£•–—‘’“”…·×é→".includes(ch) ? ch : ch.normalize("NFKD").replace(/[^\x20-\x7e]/g, ""))).join("");

export type RoadmapPdfInput = { roadmap: Roadmap; name: string; address: string; worker: string; company: string; date: Date };

export function roadmapPdf(o: RoadmapPdfInput): Buffer {
  const r = o.roadmap;
  const doc = new PdfDoc({ top: 56, bottom: 64, side: 46 }, (d) => {
    d.text(clean(o.company.toUpperCase()).slice(0, 60), d.margin.side, A4.h - 30, 8.5, C.navy, true);
    const tag = "CONFIDENTIAL – SUPPORT ROADMAP";
    d.text(tag, A4.w - d.margin.side - textWidth(tag, 8.5, true), A4.h - 30, 8.5, RED, true);
    d.line(d.margin.side, A4.h - 38, A4.w - d.margin.side, A4.h - 38, C.mist);
    d.y = A4.h - 50;
  });
  const p = (t: string, opts: Partial<Parameters<PdfDoc["para"]>[1]> = {}) => t && doc.para(clean(t), { color: C.ink, after: 3, ...opts });
  const label = (t: string) => p(t, { bold: true, size: 10, color: C.blue, after: 1 });
  const list = (items: string[]) => items.length && bullets(doc, items.map(clean), { size: 10 });
  const date = o.date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

  p("Support roadmap", { size: 22, bold: true, color: C.navy, after: 4 });
  p(o.name, { size: 14, bold: true });
  p(o.address.replace(/\s*\n\s*/g, ", "), { color: C.soft });
  p(`Generated ${date}${o.worker ? ` by ${o.worker}` : ""}`, { size: 9.5, color: C.faint, after: 6 });
  if (r.safeguarding) p("Follow your safeguarding procedure and speak to your manager or safeguarding lead before the next session.", { bold: true, color: RED, after: 6 });

  heading(doc, "Goals");
  list(r.goals.map((g) => `${g.text}${g.source ? ` (${g.source})` : ""}`));
  heading(doc, "Next session");
  p(`${r.nextFocus}${r.nextFocusWhy ? `: ${r.nextFocusWhy}` : ""}`);
  if (r.beforeYouGo.length) {
    label("Before you go");
    list(r.beforeYouGo.map((t) => `[ ] ${t}`));
  }
  if (r.flags.length) {
    heading(doc, "To check with your manager");
    for (const f of r.flags) p(`${f.type}: ${f.text}${f.source ? ` (${f.source})` : ""}${f.weeks.length ? ` · week ${f.weeks.join(", ")}` : ""}`, { color: f.type === "Review required" || f.type === "Safeguarding" ? RED : AMBER });
  }
  heading(doc, "The plan");
  list(r.sessions.map((s) => `Week ${s.week}: ${s.title}`));

  for (const s of r.sessions) {
    doc.addPage();
    p(`Week ${s.week}: ${s.title}`, { size: 16, bold: true, color: C.navy, after: 2 });
    if (s.change) p(`${s.change}: ${s.changeNote}`, { size: 9.5, color: AMBER });
    p(`Outcome: ${s.outcome}${s.outcomeSource ? ` (${s.outcomeSource})` : ""}`, { bold: true, after: 6 });
    label("Before the session");
    list([...s.prepare.map((t) => `[ ] ${t}`), ...s.checkFirst.map((t) => `Check: ${t}`), ...s.advice.map((t) => `Tip: ${t}`)]);
    label(`Session plan${s.minutes ? ` (${s.minutes})` : ""}`);
    p(`Start: ${s.start}`);
    bullets(doc, s.main.map(clean), { numbered: true, size: 10 });
    p(`Finish: ${s.finish}`);
    p(`Plan B: ${s.planB}`, { color: C.soft });
    label("What you could say");
    list([`“${s.opening}”`, `“${s.choice}”`, `When it goes well: “${s.encourage}”`, ...s.avoid.map((a) => `Avoid: ${a}`)]);
    if (s.ifTheySay.length) {
      label("If they say…");
      list(s.ifTheySay.map((t) => `“${t.they}” → ${t.reply}`));
    }
    label("Agreed risk controls");
    if (s.controls.length) list(s.controls.map((c) => `${c.text} (${c.source})`));
    else p("None in the risk assessment for this session.", { color: C.soft });
    if (s.watchFor.length) {
      label("Signs to watch for");
      list(s.watchFor.map((w) => `${w.sign} → ${w.action}`));
    }
    label("After the session");
    list([`Progress: [ ] on their own  [ ] with prompts  [ ] with full support`, `Ask: ${s.progressQuestion}`, `Resident: ${s.residentAction}`, `Worker: ${s.workerAction}`, ...(s.tell ? [`Tell: ${s.tell}`] : [])]);
    label("Notes");
    for (let n = 0; n < 4; n++) {
      doc.ensure(22);
      doc.y -= 22;
      doc.line(doc.margin.side, doc.y, A4.w - doc.margin.side, doc.y, C.mist);
    }
  }

  return doc.toBuffer((d, i, total) => {
    d.text("Suggestions to agree with the resident. Check against the original risk assessment.", d.margin.side, 30, 8, C.faint);
    const pg = `Page ${i + 1} of ${total}`;
    d.text(pg, A4.w - d.margin.side - textWidth(pg, 8), 30, 8, C.faint);
  });
}
