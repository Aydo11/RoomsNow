import { test } from "node:test";
import assert from "node:assert/strict";
import { assessmentFromForm, isSigned } from "../src/lib/assessment";

test("guided assessment keeps risk details and sign-off, and drops bad dates", () => {
  const form = new FormData();
  form.set("risk_arson", "HIGH");
  form.set("riskDetail_arson", "Fire in a bin, March 2025");
  form.set("signedBy", "Sam Taylor");
  form.set("signedOn", "2026-12-12");
  form.set("reviewBy", "not a date");
  form.set("personInvolved", "YES_AGREED");
  const a = assessmentFromForm(form);
  assert.equal(a.riskDetails?.arson, "Fire in a bin, March 2025");
  assert.equal(a.personInvolved, "YES_AGREED");
  assert.equal(a.reviewBy, undefined);
  assert.ok(isSigned(a));
  assert.ok(!isSigned({ signedBy: "Sam" }));
});
