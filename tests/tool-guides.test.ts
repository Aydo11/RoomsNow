import assert from "node:assert/strict";
import test from "node:test";
import { TOOLS } from "../src/lib/file-assurance/tool-catalog";
import { TOOL_GUIDES } from "../src/lib/tool-guides";

test("every tool in the catalogue has a guide and a demo", () => {
  for (const t of TOOLS) {
    const g = TOOL_GUIDES[t.href === "/provider/file-assurance" ? "file-audit" : t.href.split("/").at(-1)!];
    assert.ok(g, t.href);
    assert.ok(g.steps.length >= 3 && g.demo.inputs.length <= 3, t.href);
  }
});
