import assert from "node:assert/strict";
import test from "node:test";
import { parseRoadmap, personalise, roadmapPrompt, roadmapText, type RoadmapInput } from "../src/lib/file-assurance/roadmap";
import { roadmapPdf } from "../src/lib/file-assurance/roadmap-pdf";
import { pdfText } from "../src/lib/file-assurance/extract";

const input: RoadmapInput = {
  name: "Jordan Smith",
  address: "12 Elm Road, Birmingham B21 9XX",
  risk: "Section 4 Financial exploitation: Jordan does not share bank card or PIN. Reviewed 01/01/2026. Jordan lives at 12 Elm Road.",
  plan: "Section 3 Money: Jordan Smith wants to stop worrying about bills. NI AB123456C",
  other: "",
  changes: "Jordan's mate offered to manage his money.",
  preferences: "",
  previous: "",
  frequency: "weekly",
  length: "60 minutes",
  mode: "face to face",
  weeks: 6,
};

test("the AI never sees the resident's name, address, postcode or NI number", () => {
  const p = roadmapPrompt(input);
  for (const leak of ["Jordan", "Smith", "Elm Road", "B21 9XX", "AB123456C"]) assert.ok(!p.includes(leak), leak);
  assert.ok(p.includes("[R]") && p.includes("Financial exploitation"));
});

const reply = JSON.stringify({
  goals: [{ text: "Stop worrying about bills", source: "Support plan, section 3" }],
  nextFocus: "Bills",
  flags: [{ type: "Review required", text: "New offer to manage money", source: "Risk assessment, section 4", weeks: [1] }, { type: "Nonsense", text: "x" }],
  safeguarding: true,
  sessions: [
    { title: "Getting on top of bills", outcome: "[R] feels in control", controls: [{ text: "No sharing of card or PIN" }], main: ["Lay out bills", 7], ifTheySay: [{ they: "My mate will sort it", reply: "Stay curious" }] },
    { week: 2, title: "" },
  ],
});

test("the AI reply is validated: bad items dropped, sources defaulted, weeks numbered", () => {
  const r = parseRoadmap(`Here you go: ${reply}`)!;
  assert.equal(r.sessions.length, 1);
  assert.equal(r.sessions[0].week, 1);
  assert.match(r.sessions[0].controls[0].source, /check the risk assessment/);
  assert.equal(r.flags[1].type, "Review required");
  assert.equal(r.safeguarding, true);
  assert.equal(parseRoadmap("not json"), null);
});

test("the name is put back for display, and the PDF reads back as the previous roadmap", () => {
  const r = personalise(parseRoadmap(reply)!, "Jordan");
  assert.equal(r.sessions[0].outcome, "Jordan feels in control");
  assert.match(roadmapText(r), /WEEK 1: GETTING ON TOP OF BILLS/);
  const pdf = roadmapPdf({ roadmap: r, name: "Jordan Smith", address: "12 Elm Road", worker: "Sam", company: "Test Homes", date: new Date("2026-12-07") });
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  const back = pdfText(pdf);
  assert.match(back, /Getting on top of bills/);
  assert.match(back, /No sharing of card or PIN/);
});
