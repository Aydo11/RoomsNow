import assert from "node:assert/strict";
import test from "node:test";
import { DOC_TOOLS, docPrompt, docSystem, docTool, parseDoc } from "../src/lib/file-assurance/doc-tools";

const person = { name: "Jane Doherty", dob: "", ni: "", address: "4 Elm Road, Birmingham B23 6AA", phone: "" };
const ctx = { worker: "Sam Lee", company: "Acme Housing", today: "07/12/2026" };

test("every tool has a unique slug, a required input and three verdicts", () => {
  assert.equal(new Set(DOC_TOOLS.map((t) => t.slug)).size, DOC_TOOLS.length);
  for (const t of DOC_TOOLS) {
    assert.ok(t.inputs.some((i) => i.required), t.slug);
    assert.match(docSystem(t), /Reply with JSON only/);
  }
});

test("the resident's name and address never reach the prompt", () => {
  const t = docTool("referral")!;
  const prompt = docPrompt(t, { referral: "Jane Doherty, 4 Elm Road, B23 6AA. Jane uses alcohol daily. NI AB123456C", criteria: "" }, "", person, ctx);
  assert.doesNotMatch(prompt, /Jane|Doherty|Elm Road|B23 6AA|AB123456C/);
  assert.match(prompt, /\[NAME\]/);
});

test("reads a reply, puts the details back and drops junk", () => {
  const t = docTool("incident")!;
  const reply = `Sure:\n${JSON.stringify({ level: 2, headline: "[FIRST NAME] was hurt.", sections: [{ title: "Safeguarding check", items: [{ status: "risk", text: "Call [NAME]'s social worker" }, { status: "weird", text: "x" }, { nope: 1 }] }, { title: "Empty", items: [] }], draft: "Report about [NAME] at [ADDRESS]" })}`;
  const r = parseDoc(reply, t, person)!;
  assert.equal(r.verdict, "Safeguarding referral likely");
  assert.equal(r.headline, "Jane was hurt.");
  assert.equal(r.sections.length, 1);
  assert.deepEqual(r.sections[0].items.map((i) => i.status), ["risk", "info"]);
  assert.equal(r.draft, "Report about Jane Doherty at 4 Elm Road, Birmingham, B23 6AA");
  assert.equal(parseDoc("not json", t, person), null);
  assert.equal(parseDoc(JSON.stringify({ sections: [] }), t, person), null);
});

test("tools without a draft never return one", () => {
  const r = parseDoc(JSON.stringify({ level: 1, sections: [{ title: "Actions", items: [{ status: "gap", text: "Add a lone working policy" }] }], draft: "x" }), docTool("policies")!, { name: "", dob: "", ni: "", address: "", phone: "" })!;
  assert.equal(r.draft, "");
  assert.equal(r.verdict, "Some gaps");
});
