import { readZip, writeZip } from "./zip";
import { redact } from "./redact";

/**
 * Form Filler: a provider uploads one of their own blank Word forms (a needs
 * assessment, risk assessment, missed meeting letter...) and the resident's
 * documents. We find the blanks in the form ourselves, the AI says what goes
 * in each one, the worker checks the answers, and we write them back into the
 * same .docx so the layout, logo and tables stay exactly as they were.
 *
 * Blanks we find in word/document.xml:
 * - "cell":   an empty table cell, labelled by the cell to its left and/or above
 * - "after":  a line ending in ":" with nothing after it ("Date:")
 * - "filler": a run of ____ or ………… inside a line ("I ______ of ______")
 * - "tick":   an option line ("o Living with parents") or a Yes/No/Mr/Mrs cell
 *
 * Nothing is stored. The resident's name, date of birth, NI number, address and
 * phone are never sent to the AI: it writes [NAME], [DOB]... and we put the
 * real details back here.
 */

export const FORM_FILL_PRICE = 3;

export type SlotKind = "cell" | "after" | "filler" | "tick";
/** `top`: a table cell labelled only by the header above it, so one row of a list (contacts, addresses). */
export type Slot = { id: string; kind: SlotKind; label: string; top?: boolean };

type Cell = { table: number; row: number; col: number; span: number; merged: boolean; text: string };
type Para = { start: number; end: number; text: string; cell: Cell | null };
type Target = Slot & { para: number; filler?: number };

const TAG = /<(\/?)(w:tbl|w:tr|w:tc|w:p)(?=[\s>/])[^>]*?(\/?)>/g;
const T_EL = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g;
const FILLER = /_{3,}|…[….]+|\.{4,}/g;
const BLANK = /^(?:[\s_.…\-–]*|(?:click|tap)(?: or tap)? here to enter (?:text|a date)\.?)$/i;
const TICK_LINE = /^\s*(o|☐|□)\s+\S/;
const OPTION = /^(yes|no|n\/a|mr|mrs|miss|ms|mx|dr|male|female|other|l|m|h|low|medium|high|y|n)$/i;

const unxml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Text boxes repeat their text in an mc:Fallback copy and sit inside another paragraph: read neither twice.
const ownXml = (p: string) => p.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "").replace(/<w:txbxContent>[\s\S]*?<\/w:txbxContent>/g, "");
const paraText = (p: string) => unxml([...ownXml(p).matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g)].map((m) => (m[0] === "<w:tab/>" ? "\t" : m[0] === "<w:br/>" ? "\n" : m[1])).join(""));
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Paragraphs in document order, each with the table cell it sits in. */
function scan(xml: string): Para[] {
  const fallbacks = [...xml.matchAll(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g)].map((m) => [m.index!, m.index! + m[0].length]);
  const inFallback = (at: number) => fallbacks.some(([a, b]) => at > a && at < b);
  const paras: Para[] = [];
  const tables: { id: number; row: number; col: number }[] = [];
  const cells: Cell[] = [];
  const open: number[] = [];
  let tableCount = 0;
  for (const m of xml.matchAll(TAG)) {
    const [whole, close, tag, self] = m;
    const at = m.index!;
    if (inFallback(at)) continue;
    if (tag === "w:tbl") {
      if (close) tables.pop();
      else tables.push({ id: tableCount++, row: -1, col: 0 });
    } else if (tag === "w:tr" && !close && tables.length) {
      tables.at(-1)!.row++;
      tables.at(-1)!.col = 0;
    } else if (tag === "w:tc" && tables.length) {
      if (close) cells.pop();
      else {
        const t = tables.at(-1)!;
        const pr = xml.slice(at, at + 4000).match(/^<w:tc(?:\s[^>]*)?>\s*(<w:tcPr>[\s\S]*?<\/w:tcPr>)?/)?.[1] ?? "";
        const span = Number(pr.match(/<w:gridSpan w:val="(\d+)"/)?.[1] ?? 1);
        cells.push({ table: t.id, row: t.row, col: t.col, span, merged: /<w:vMerge\/>|<w:vMerge w:val="continue"\/>/.test(pr), text: "" });
        t.col += span;
      }
    } else if (tag === "w:p") {
      if (close) {
        const i = open.pop();
        if (i !== undefined) paras[i].end = at + whole.length;
      } else {
        paras.push({ start: at, end: at + whole.length, text: "", cell: cells.at(-1) ?? null });
        if (!self) open.push(paras.length - 1);
      }
    }
  }
  for (const p of paras) {
    p.text = paraText(xml.slice(p.start, p.end));
    if (p.cell) p.cell.text = clean(`${p.cell.text} ${p.text}`);
  }
  return paras;
}

/** Every blank in the form, in document order, plus the form's text with each blank marked ⟦S1⟧. */
function findSlots(xml: string) {
  const paras = scan(xml);
  const allCells = [...new Set(paras.map((p) => p.cell).filter((c): c is Cell => Boolean(c)))];
  const blank = (c: Cell) => BLANK.test(c.text);
  const targets: Target[] = [];
  const seen = new Set<Cell>();
  const add = (t: Omit<Target, "id">) => targets.push({ ...t, id: `S${targets.length + 1}`, label: clean(t.label).slice(0, 300) });
  const labelFor = (c: Cell) => {
    const row = allCells.filter((x) => x.table === c.table && x.row === c.row && !x.merged && x.col < c.col && !blank(x));
    const left = row.at(-1)?.text ?? "";
    const above = allCells.filter((x) => x.table === c.table && x.row < c.row && !x.merged && !blank(x) && x.col <= c.col && c.col < x.col + x.span).at(-1)?.text ?? "";
    return { left, above };
  };

  paras.forEach((p, i) => {
    const c = p.cell;
    if (c?.merged) return;
    if (c && blank(c)) {
      if (seen.has(c)) return;
      seen.add(c);
      const { left, above } = labelFor(c);
      const label = left && above && !OPTION.test(left) ? `${above} – ${left}` : left && !OPTION.test(left) ? left : above;
      if (label) add({ kind: "cell", label, para: i, ...(!(left && !OPTION.test(left)) && { top: true }) });
      return;
    }
    if (c && OPTION.test(clean(c.text)) && !seen.has(c) && clean(p.text)) {
      seen.add(c);
      const question = labelFor(c).left;
      const q = allCells.filter((x) => x.table === c.table && x.row === c.row && x.col < c.col && !OPTION.test(x.text) && !blank(x)).at(-1)?.text ?? question;
      if (q) add({ kind: "tick", label: `${q} – ${clean(c.text)}`, para: i });
      return;
    }
    if (/<w:txbxContent/.test(xml.slice(p.start, p.end))) return;
    if (TICK_LINE.test(p.text) && clean(p.text).length > 3) return add({ kind: "tick", label: p.text.replace(TICK_LINE, (m, x) => m.replace(x, "")), para: i });
    const fills = [...p.text.matchAll(FILLER)];
    if (fills.length) {
      // A line that is only "______" is labelled by the line above it.
      const before = clean(p.text.replace(FILLER, "")) ? "" : `${paras.slice(0, i).reverse().find((x) => clean(x.text.replace(FILLER, "")))?.text ?? ""} → `;
      return fills.forEach((f, k) => add({ kind: "filler", label: before + p.text.slice(0, f.index).replace(FILLER, "…") + "▢" + p.text.slice(f.index! + f[0].length).replace(FILLER, "…"), para: i, filler: k }));
    }
    if (!c && /:\s*$/.test(p.text) && clean(p.text).length <= 80) add({ kind: "after", label: p.text.replace(/:\s*$/, ""), para: i });
  });

  // The form as text for the AI: one line per paragraph, table rows on one line.
  const byPara = new Map<number, Target[]>();
  for (const t of targets) byPara.set(t.para, [...(byPara.get(t.para) ?? []), t]);
  const lines: string[] = [];
  let lastKey = "";
  paras.forEach((p, i) => {
    if (p.cell?.merged) return;
    const ts = byPara.get(i) ?? [];
    let text = clean(p.text);
    const first = ts[0];
    if (first?.kind === "cell") text = `⟦${first.id}⟧`;
    else if (first?.kind === "after") text = `${text} ⟦${first.id}⟧`;
    else if (first?.kind === "tick") text = `⟦${first.id} tick?⟧ ${text}`;
    else if (first?.kind === "filler") {
      let k = 0;
      text = clean(p.text.replace(FILLER, () => `⟦${ts[k++]?.id ?? "?"}⟧`));
    }
    if (!text || (p.cell && BLANK.test(text))) return;
    const key = p.cell ? `t${p.cell.table}r${p.cell.row}` : `p${i}`;
    if (key === lastKey && lines.length) lines[lines.length - 1] += ` | ${text}`;
    else lines.push(text);
    lastKey = key;
  });
  return { paras, targets, text: lines.join("\n") };
}

const DOC = "word/document.xml";
function documentXml(buf: Buffer) {
  const zip = readZip(buf);
  const xml = zip.get(DOC)?.toString("utf8");
  if (!xml) throw new Error("This isn't a Word document we can read. Save it as .docx and try again.");
  return { zip, xml };
}

/** The blanks in a .docx form, and the form's text with each blank marked. */
export function readForm(buf: Buffer): { slots: Slot[]; text: string } {
  const { targets, text } = findSlots(documentXml(buf).xml);
  return { slots: targets.map(({ id, kind, label, top }) => ({ id, kind, label, ...(top && { top }) })), text };
}

/** Run properties for new text: the paragraph's first run, without underline or placeholder grey. */
function runProps(p: string) {
  const own = ownXml(p);
  const r = own.match(/<w:r(?:\s[^>]*)?>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/)?.[1] ?? own.match(/<w:pPr>[\s\S]*?(<w:rPr>[\s\S]*?<\/w:rPr>)[\s\S]*?<\/w:pPr>/)?.[1] ?? "";
  return r.replace(/<w:u(?:\s[^>]*)?\/>|<w:rStyle w:val="PlaceholderText"\/>|<w:vanish\/>|<w:color(?:\s[^>]*)?\/>/g, "");
}
const tText = (s: string) => s.split("\n").map((line) => line.split("\t").map((x) => `<w:t xml:space="preserve">${esc(x)}</w:t>`).join("<w:tab/>")).join("<w:br/>");
const run = (s: string, rPr: string) => `<w:r>${rPr}${tText(s)}</w:r>`;
const selfClosed = (p: string) => (/^<w:p(?:\s[^>]*)?\/>$/.test(p) ? p.replace(/\/>$/, "></w:p>") : p);
const appendRun = (p: string, r: string) => {
  const q = selfClosed(p);
  return q.slice(0, q.lastIndexOf("</w:p>")) + r + "</w:p>";
};

/** Replaces character ranges of a paragraph's own text in place, so its formatting is kept. */
function editRanges(p: string, edits: { from: number; to: number; value: string }[]) {
  let pos = 0;
  return p.replace(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g, (m, inner: string | undefined) => {
    if (inner === undefined) {
      pos += 1;
      return m;
    }
    const text = unxml(inner);
    const a = pos;
    const b = pos + text.length;
    pos = b;
    let out = "";
    for (let i = a; i < b; i++) {
      const e = edits.find((x) => i >= x.from && i < x.to);
      if (!e) out += text[i - a];
      else if (i === e.from) out += e.value;
    }
    return out.includes("\n") ? `<w:t xml:space="preserve">${out.split("\n").map(esc).join('</w:t><w:br/><w:t xml:space="preserve">')}</w:t>` : `<w:t xml:space="preserve">${esc(out)}</w:t>`;
  });
}

/**
 * Writes the answers into the form and returns the new .docx. `values` maps
 * slot ids to text; a tick slot is ticked when its value is "tick". Empty
 * values leave the blank as it was. Everything else in the file is untouched.
 */
export function fillForm(buf: Buffer, values: Record<string, string>): Buffer {
  const { zip, xml } = documentXml(buf);
  const { paras, targets } = findSlots(xml);
  const byPara = new Map<number, Target[]>();
  for (const t of targets) if ((values[t.id] ?? "").trim()) byPara.set(t.para, [...(byPara.get(t.para) ?? []), t]);
  const edits = [...byPara.entries()].map(([i, ts]) => {
    const p = paras[i];
    const old = xml.slice(p.start, p.end);
    const v = (t: Target) => values[t.id].trim().slice(0, 5000);
    const t = ts[0];
    let out = old;
    if (t.kind === "cell") out = appendRun(old.replace(T_EL, (m) => (BLANK.test(unxml(m.replace(/<[^>]+>/g, ""))) ? '<w:t xml:space="preserve"></w:t>' : m)), run(v(t), runProps(old)));
    else if (t.kind === "after") out = appendRun(old, run(` ${v(t)}`, runProps(old)));
    else if (t.kind === "tick") {
      if (v(t).toLowerCase() !== "tick") return null;
      const m = p.text.match(TICK_LINE);
      if (m) {
        const at = p.text.indexOf(m[1]);
        out = editRanges(old, [{ from: at, to: at + m[1].length, value: "☒" }]);
      } else {
        const at = p.text.search(/\S/);
        out = editRanges(old, [{ from: at, to: at + 1, value: `☒ ${p.text[at]}` }]);
      }
    } else {
      const fills = [...p.text.matchAll(FILLER)];
      out = editRanges(old, ts.map((x) => {
        const from = fills[x.filler!].index!;
        const to = from + fills[x.filler!][0].length;
        // One space between the answer and the words around it, none before punctuation.
        const pre = from > 0 && !/\s/.test(p.text[from - 1]) ? " " : "";
        const post = to < p.text.length && !/[\s,.;:!?)]/.test(p.text[to]) ? " " : "";
        return { from, to, value: `${pre}${v(x)}${post}` };
      }));
    }
    return { start: p.start, end: p.end, out };
  }).filter((e): e is { start: number; end: number; out: string } => Boolean(e));

  // shortcut: an edit inside a text box's paragraph that is itself being edited is dropped; forms rarely put blanks there.
  let doc = xml;
  let floor = Infinity;
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    if (e.end > floor) continue;
    doc = doc.slice(0, e.start) + e.out + doc.slice(e.end);
    floor = e.start;
  }
  // Filled "Click here to enter text" boxes shouldn't stay in placeholder mode.
  if (edits.length) doc = doc.replace(/<w:showingPlcHdr\/>/g, "");
  zip.set(DOC, Buffer.from(doc, "utf8"));
  return writeZip(zip);
}

/* ---------- The AI step ---------- */

export type Person = {
  name: string;
  dob: string;
  ni: string;
  address: string;
  phone: string;
  email?: string;
  room?: string;
  moveIn?: string;
  previous?: string;
  worker?: string;
  appointment?: string;
  formDate?: string;
};

const POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i;
function addressParts(address: string) {
  const postcode = address.match(POSTCODE)?.[0].toUpperCase() ?? "";
  const lines = address.replace(POSTCODE, "").split(address.includes("\n") ? /\n+/ : /,+/).map((l) => l.trim()).filter(Boolean);
  return { lines, postcode, full: [...lines, postcode].filter(Boolean).join(", ") };
}

/** The resident's own details, which the AI writes as placeholders. */
export function tokens(p: Person): Record<string, string> {
  const a = addressParts(p.address);
  return {
    "[NAME]": p.name.trim(),
    "[FIRST NAME]": p.name.trim().split(/\s+/)[0] ?? "",
    "[DOB]": p.dob.trim(),
    "[NI]": p.ni.trim().toUpperCase(),
    "[ADDRESS]": a.full,
    "[ADDRESS LINE 1]": a.lines[0] ?? "",
    "[ADDRESS LINE 2]": a.lines[1] ?? "",
    "[ADDRESS LINE 3]": a.lines.slice(2).join(", "),
    "[POSTCODE]": a.postcode,
    "[PHONE]": p.phone.trim(),
    "[EMAIL]": p.email?.trim() ?? "",
    "[ROOM]": p.room?.trim() ?? "",
    "[MOVE-IN DATE]": p.moveIn?.trim() ?? "",
    "[PREVIOUS ADDRESS]": addressParts(p.previous ?? "").full,
    "[SUPPORT WORKER]": p.worker?.trim() ?? "",
    "[NEXT APPOINTMENT]": p.appointment?.trim() ?? "",
    "[FORM DATE]": p.formDate?.trim() ?? "",
  };
}

/** Blanks whose label plainly asks for one of the details the worker typed, filled without the AI. */
const KNOWN: [RegExp, string][] = [
  [/^(?:resident'?s?|client'?s?|tenant'?s?|service user'?s?|full|your)?\s*(?:full\s*)?name$/i, "[NAME]"],
  [/^(?:date of birth|d\.?o\.?b\.?)$/i, "[DOB]"],
  [/^(?:national insurance(?: number| no\.?)?|ni(?: number| no\.?)?)$/i, "[NI]"],
  [/^(?:(?:tel(?:ephone)?|mobile|phone|contact)(?: number| no\.?)?)$/i, "[PHONE]"],
  [/^e-?mail(?: address)?$/i, "[EMAIL]"],
  [/^(?:current |property |your )?address$/i, "[ADDRESS]"],
  [/^post\s?code$/i, "[POSTCODE]"],
  [/^room(?: number| no\.?)?$/i, "[ROOM]"],
  [/^(?:move[- ]?in|start|tenancy start|licence start)(?: date)?$/i, "[MOVE-IN DATE]"],
  [/^previous address$/i, "[PREVIOUS ADDRESS]"],
  [/^(?:support worker|key ?worker|staff name|completed by|assessor)$/i, "[SUPPORT WORKER]"],
  [/^date(?: completed| of (?:assessment|completion))?$/i, "[FORM DATE]"],
];

/** The detail a blank asks for, when its label is just that ("Date of birth:", "Room no."). */
export function knownFill(slot: Slot, p: Person) {
  if (slot.kind === "tick" || slot.top) return "";
  const label = slot.label.replace(/[:*.\s▢…]+$/, "").trim();
  const token = KNOWN.find(([re]) => re.test(label))?.[1];
  return token ? tokens(p)[token] : "";
}

/** Puts the real details back, and drops anything our redaction left in. */
export function personalise(value: string, p: Person) {
  let out = value;
  for (const [k, v] of Object.entries(tokens(p))) out = out.split(k).join(v);
  return out.replace(/\[(?:removed|NI number|card number|sort code|postcode|address)\]/gi, "").replace(/[ \t]{2,}/g, " ").trim();
}

/** Text the AI may see: personal identifiers out, the resident's details swapped for placeholders. */
export function strip(text: string, p: Person) {
  let out = redact(text, []);
  const t = tokens(p);
  // Numbers and codes match with or without spaces ("QQ123456C" = "QQ 12 34 56 C").
  const swap = (value: string, token: string, loose = false) => {
    const v = loose ? value.replace(/\s+/g, "") : value.trim();
    if (v.length < 3) return;
    const chars = loose ? [...v] : v.split(/\s+/);
    out = out.replace(new RegExp(chars.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"), "gi"), token);
  };
  swap(t["[NAME]"], "[NAME]");
  for (const part of t["[NAME]"].split(/\s+/)) if (part.length >= 3) swap(part, "[FIRST NAME]");
  for (const k of ["[DOB]", "[NI]", "[PHONE]", "[POSTCODE]"]) swap(t[k], k, true);
  swap(t["[EMAIL]"], "[EMAIL]");
  for (const line of addressParts(p.previous ?? "").lines) swap(line, "[PREVIOUS ADDRESS]");
  for (const k of ["[ADDRESS LINE 1]", "[ADDRESS LINE 2]", "[ADDRESS LINE 3]"]) swap(t[k], k);
  return out.replace(POSTCODE, "[POSTCODE]");
}

export const FILL_SYSTEM = `You fill in a blank form for a UK supported accommodation provider, for one resident, using the resident's own documents and the support worker's notes. The form's text is given with each blank marked ⟦S1⟧, ⟦S2⟧ and so on. A blank marked ⟦S5 tick?⟧ is an option to tick, circle or choose (an "o" list item, or a Yes / No / Mr / Mrs box).

Rules:
- Use only the documents, the worker's notes and the details given. Never invent facts, dates, times, amounts, diagnoses, names, services or phone numbers. If you can't find the answer, leave that blank out of your reply.
- The resident's details were taken out before you saw the documents. Write them with these placeholders exactly, and they are put back afterwards: [NAME] (full name), [FIRST NAME], [DOB], [NI], [ADDRESS] (one line), [ADDRESS LINE 1], [ADDRESS LINE 2], [ADDRESS LINE 3], [POSTCODE], [PHONE], [EMAIL], [ROOM], [MOVE-IN DATE], [PREVIOUS ADDRESS], [SUPPORT WORKER], [NEXT APPOINTMENT] (date, time and place of the next meeting), [FORM DATE] (the date the form is completed). Use them wherever the form asks for those details, even if the documents don't show them.
- Never fill a signature blank: the person signs it by hand.
- A date or time comes from the documents, the notes or the placeholders. Use [FORM DATE] for the date the form is completed, or the date beside the person completing it, and [NEXT APPOINTMENT] for a meeting the form asks the resident to attend.
- Match each blank: short answers for short blanks (a name, a date, an amount, L/M/H), full plain sentences for "details", "reasons", "history" or "support needed" boxes. Write in the voice of the form: first person where the form speaks as the resident ("I ..."), third person in staff reports.
- For a tick? blank reply "tick" only when the documents clearly show that option applies; for Yes / No pairs tick just one.
- For an empty box beside an option (an ethnic group, a checklist item), write "X" when it applies, and leave the others out.
- In a table with several empty rows (previous addresses, benefits, actions), fill one row per item from the top.
- Keep risks, needs and history factual and respectful, as the documents record them. No medical, legal or benefits advice.

Reply with JSON only:
{"fill": {"S1": "text or tick"}, "missing": ["an important blank you couldn't fill, and where the worker can find it"]}`;

export function fillPrompt(form: string, sources: string, notes: string, p: Person, ctx: { worker: string; company: string; today: string; formName: string }) {
  const have = Object.entries(tokens(p)).filter(([, v]) => v).map(([k]) => k);
  const cap = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}\n[cut short]` : t);
  return [
    `Today's date: ${ctx.today}. Person completing the form: ${ctx.worker}, support worker at ${ctx.company}.`,
    `Resident details the worker has given (use the placeholders): ${have.join(", ") || "none"}. Placeholders not listed are unknown: leave those blanks out.`,
    notes.trim() && `--- WORKER'S NOTES (use these for this form) ---\n${cap(strip(notes, p), 6000)}`,
    `--- THE RESIDENT'S DOCUMENTS ---\n${cap(strip(sources, p), 70_000) || "None uploaded: fill only what the notes and details give."}`,
    `--- THE FORM TO FILL: ${ctx.formName} ---\n${cap(strip(form, p), 40_000)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Reads the AI's reply: only known slot ids, strings only. Null when unusable. */
export function parseFill(reply: string, slots: Slot[]): { fill: Record<string, string>; missing: string[] } | null {
  let v: unknown;
  try {
    v = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
  const o = v as { fill?: Record<string, unknown>; missing?: unknown };
  if (!o || typeof o.fill !== "object" || !o.fill) return null;
  const ids = new Set(slots.map((s) => s.id));
  const fill: Record<string, string> = {};
  for (const [k, val] of Object.entries(o.fill)) if (ids.has(k) && typeof val === "string" && val.trim()) fill[k] = val.trim().slice(0, 5000);
  const missing = Array.isArray(o.missing) ? o.missing.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 300)).slice(0, 20) : [];
  return { fill, missing };
}
