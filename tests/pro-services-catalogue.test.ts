import assert from "node:assert/strict";
import test from "node:test";
import { DEMO_SLUG, DEMO_STORIES, PRO_BUYABLES, PRO_SERVICE_KEYS } from "../src/lib/pro-services";

test("every Pro Service has buyable items, a demo and a unique slug", () => {
  for (const key of PRO_SERVICE_KEYS) {
    assert.ok(PRO_BUYABLES.some((b) => b.service === key), `${key} has nothing to buy`);
    assert.ok(DEMO_STORIES[key].captions.length > 0, `${key} has no demo`);
  }
  assert.equal(new Set(Object.values(DEMO_SLUG)).size, PRO_SERVICE_KEYS.length);
});

test("buyable keys are unique and every price is a positive whole number of pence", () => {
  assert.equal(new Set(PRO_BUYABLES.map((b) => b.key)).size, PRO_BUYABLES.length);
  for (const b of PRO_BUYABLES) assert.ok(Number.isInteger(b.amount) && b.amount > 0, b.key);
});
