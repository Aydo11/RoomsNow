import assert from "node:assert/strict";
import test from "node:test";
import { readZip, writeZip } from "../src/lib/file-assurance/zip";
import { docxText } from "../src/lib/file-assurance/extract";
import { fillForm, knownFill, parseFill, personalise, readForm, strip, type Person } from "../src/lib/file-assurance/form-fill";

const p = (t: string, rPr = "") => `<w:p><w:r>${rPr}<w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const tc = (inner: string, pr = "") => `<w:tc>${pr ? `<w:tcPr>${pr}</w:tcPr>` : ""}${inner}</w:tc>`;
const BODY = [
  p("Missed Meeting Letter"),
  `<w:tbl><w:tr>${tc(p("Resident name"))}${tc("<w:p/>")}</w:tr><w:tr>${tc(p("Do you use drugs?"))}${tc(p("Yes"))}${tc(p("No"))}</w:tr><w:tr>${tc(p("Notes"), '<w:gridSpan w:val="3"/>')}</w:tr><w:tr>${tc("<w:p/>", '<w:gridSpan w:val="3"/>')}</w:tr></w:tbl>`,
  p("Date:"),
  p("We were due to meet ……………… but you did not attend.", "<w:rPr><w:b/></w:rPr>"),
  p("o Living with parents"),
  p("Signature: ________"),
].join("");
const docx = () => writeZip(new Map([["[Content_Types].xml", Buffer.from("<Types/>")], ["word/document.xml", Buffer.from(`<w:document><w:body>${BODY}</w:body></w:document>`)]]));

test("finds the blanks in a Word form", () => {
  const { slots, text } = readForm(docx());
  assert.deepEqual(slots.map((s) => [s.kind, s.label]), [
    ["cell", "Resident name"],
    ["tick", "Do you use drugs? – Yes"],
    ["tick", "Do you use drugs? – No"],
    ["cell", "Notes"],
    ["after", "Date"],
    ["filler", "We were due to meet ▢ but you did not attend."],
    ["tick", "Living with parents"],
    ["filler", "Signature: ▢"],
  ]);
  assert.match(text, /Resident name \| ⟦S1⟧/);
  assert.match(text, /⟦S2 tick\?⟧ Yes/);
});

test("writes answers into the same form and keeps its formatting", () => {
  const out = fillForm(docx(), { S1: "Jane Doe", S3: "tick", S4: "Line one\nLine two", S5: "07/12/2026", S6: "3 Dec at 2pm", S7: "tick", S8: "" });
  const text = docxText(out);
  assert.match(text, /Resident name \| Jane Doe/);
  assert.match(text, /Yes \| ☒ No/);
  assert.match(text, /Line one\nLine two/);
  assert.match(text, /Date: 07\/12\/2026/);
  assert.match(text, /We were due to meet 3 Dec at 2pm but you did not attend\./);
  assert.match(text, /☒ Living with parents/);
  assert.match(text, /Signature: ________/);
  // The bold run stays bold: the filler was replaced inside it.
  assert.match(readZip(out).get("word/document.xml")!.toString(), /<w:b\/><\/w:rPr><w:t xml:space="preserve">We were due to meet 3 Dec at 2pm but/);
});

test("the resident's details never reach the AI and are put back after", () => {
  const who: Person = { name: "Jane Doe", dob: "01/02/1990", ni: "QQ123456C", address: "12 High St\nBirmingham\nB1 1AA", phone: "07700 900123" };
  const sent = strip("Jane Doe (DOB 01/02/1990) of 12 High St, Birmingham B1 1AA, NI QQ 12 34 56 C, phone 07700 900123. Jane is calm.", who);
  for (const leak of ["Jane", "Doe", "1990", "High St", "B1 1AA", "QQ", "07700"]) assert.ok(!sent.includes(leak), `${leak} leaked: ${sent}`);
  assert.equal(personalise("[NAME], [ADDRESS LINE 1], [POSTCODE], [DOB]", who), "Jane Doe, 12 High St, B1 1AA, 01/02/1990");
  assert.equal(personalise("NI: [NI number]", { ...who, ni: "" }), "NI:");
});

test("AI replies: only known blanks, strings only", () => {
  const slots = readForm(docx()).slots;
  assert.deepEqual(parseFill('ok {"fill": {"S1": "A", "S99": "x", "S2": 3}, "missing": ["GP"]}', slots), { fill: { S1: "A" }, missing: ["GP"] });
  assert.equal(parseFill("no json", slots), null);
});

test("fills plainly labelled blanks from the worker's details, not list rows", () => {
  const who: Person = { name: "Jane Doe", dob: "01/02/1990", ni: "", address: "12 High St, B1 1AA", phone: "", room: "4", moveIn: "03/11/2026", formDate: "07/12/2026", worker: "Sam Lee" };
  const slot = (label: string, kind: "cell" | "after" | "filler" | "tick" = "after", top = false) => knownFill({ id: "S1", kind, label, ...(top && { top }) }, who);
  assert.equal(slot("Date of birth"), "01/02/1990");
  assert.equal(slot("Room No."), "4");
  assert.equal(slot("Move in date", "cell"), "03/11/2026");
  assert.equal(slot("Name: ▢", "filler"), "Jane Doe");
  assert.equal(slot("Date"), "07/12/2026");
  assert.equal(slot("Key worker"), "Sam Lee");
  assert.equal(slot("Name", "cell", true), "", "a header over a list of contacts");
  assert.equal(slot("Next of kin – Name", "cell"), "");
  assert.equal(slot("NI number"), "", "unknown details stay for the AI");
  assert.equal(slot("Yes", "tick"), "");
});

test("keeps email and previous address from the AI", () => {
  const who: Person = { name: "Jane Doe", dob: "", ni: "", address: "", phone: "", email: "jane.d@example.com", previous: "8 Oak Lane, Walsall" };
  const sent = strip("Contact jane.d@example.com. Lived at 8 Oak Lane, Walsall until May.", who);
  assert.doesNotMatch(sent, /jane\.d@|Oak Lane|Walsall/);
  assert.equal(personalise("[EMAIL] / [PREVIOUS ADDRESS]", who), "jane.d@example.com / 8 Oak Lane, Walsall");
});
