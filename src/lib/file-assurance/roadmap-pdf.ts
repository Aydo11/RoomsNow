import { A4, PdfDoc, hex, textWidth, wrap } from "../pdf";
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

/**
 * The resident's copy: a one-road picture of the plan to go through together
 * and leave with them (and keep on file). Plain words only: no risk controls,
 * flags or sources, which stay in the worker's copy.
 */
export function residentPdf(o: RoadmapPdfInput): Buffer {
  const r = o.roadmap;
  const first = clean(o.name.split(/\s+/)[0] || "Me");
  const GREEN = hex("#2E9E6B"), ROAD = hex("#3A4A5C"), GOLD = hex("#F5B544"), CARD = hex("#F4F7FB");
  const doc = new PdfDoc({ top: 50, bottom: 70, side: 46 });
  const x0 = doc.margin.side, roadX = x0 + 22, cardX = x0 + 60, cardW = A4.w - doc.margin.side - cardX;
  const date = o.date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

  doc.rect(0, A4.h - 120, A4.w, 120, C.navy);
  doc.text(`${first}'s roadmap`, x0, A4.h - 62, 28, C.white, true);
  doc.text(clean(`Made with ${o.worker || "my support worker"}${o.company ? `, ${o.company}` : ""} · ${date}`), x0, A4.h - 88, 11, hex("#C5D1DD"));
  doc.y = A4.h - 140;

  doc.para("Where I'm heading", { size: 15, bold: true, color: C.navy, after: 2 });
  for (const g of r.goals.slice(0, 5)) {
    doc.ensure(20);
    doc.rect(x0, doc.y - 15, 10, 10, GOLD);
    doc.para(clean(g.text), { x: x0 + 18, color: C.ink, size: 11.5, after: 2 });
  }
  doc.y -= 8;
  doc.para("My route, one step at a time", { size: 15, bold: true, color: C.navy, after: 6 });

  r.sessions.forEach((s, i) => {
    const step = clean(`My step: ${s.residentAction}`);
    const tall = (t: string, size: number, bold = false) => wrap(t, cardW - 20, size, bold).length * size * 1.45;
    const h = 14 + tall(clean(`Week ${s.week}: ${s.title}`), 12.5, true) + tall(clean(s.outcome), 10.5) + tall(step, 10.5, true) + 10 * 1.45 + 8;
    doc.ensure(h + 10);
    const top = doc.y;
    // The road runs down the left, with a numbered stop for each week.
    doc.rect(roadX - 4, top - h - 10, 8, h + 10, ROAD);
    for (let y = top - 8; y > top - h - 6; y -= 14) doc.rect(roadX - 0.75, y - 6, 1.5, 6, GOLD);
    doc.rect(roadX - 14, top - 30, 28, 28, i === 0 ? GOLD : C.white, ROAD);
    const n = String(s.week);
    doc.text(n, roadX - textWidth(n, 13, true) / 2, top - 21, 13, C.navy, true);
    doc.rect(cardX, top - h, cardW, h, CARD, C.mist);
    doc.y = top - 4;
    doc.para(clean(`Week ${s.week}: ${s.title}`), { x: cardX + 10, width: cardW - 20, size: 12.5, bold: true, color: C.navy, after: 1 });
    doc.para(clean(s.outcome), { x: cardX + 10, width: cardW - 20, size: 10.5, color: C.soft, after: 2 });
    doc.para(step, { x: cardX + 10, width: cardW - 20, size: 10.5, bold: true, color: GREEN, after: 2 });
    doc.para("[ ] Done     How did it go?   [ ] Easy   [ ] OK   [ ] Hard", { x: cardX + 10, width: cardW - 20, size: 10, color: C.ink });
    doc.y = top - h - 10;
  });

  doc.ensure(120);
  doc.y -= 6;
  doc.rect(roadX - 14, doc.y - 28, 28, 28, GOLD, ROAD);
  doc.text("*", roadX - 3, doc.y - 21, 16, C.navy, true);
  doc.y -= 4;
  doc.para("Goal reached!", { x: cardX, size: 13, bold: true, color: C.navy, after: 16 });
  doc.para("We agreed this plan together. I can ask to change it at any time.", { size: 10.5, color: C.soft, after: 14 });
  for (const who of [`Me (${first})`, "My support worker"]) {
    doc.ensure(30);
    doc.y -= 26;
    doc.text(clean(who), x0, doc.y, 10, C.soft);
    doc.line(x0 + 130, doc.y - 2, x0 + 360, doc.y - 2, C.faint);
    doc.text("Date", x0 + 380, doc.y, 10, C.soft);
    doc.line(x0 + 410, doc.y - 2, A4.w - doc.margin.side, doc.y - 2, C.faint);
  }

  return doc.toBuffer((d, i, total) => {
    const pg = `Page ${i + 1} of ${total}`;
    d.text("This is my copy. Keep it somewhere safe.", d.margin.side, 30, 8.5, C.faint);
    d.text(pg, A4.w - d.margin.side - textWidth(pg, 8.5), 30, 8.5, C.faint);
  });
}
