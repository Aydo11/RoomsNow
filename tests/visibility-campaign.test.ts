import test from "node:test";
import assert from "node:assert/strict";
import { compareVisibility, timesMore } from "../src/lib/visibility-proof";
import { emailRenderer } from "./helpers/email-renderer";

const now = new Date("2026-12-08T12:00:00Z");
const weeksAgo = (w: number) => new Date(now.getTime() - w * 7 * 86_400_000);
const row = (promoted: boolean, views: number, enquiries: number, weeks: number) => ({
  publishedAt: weeksAgo(weeks), views, enquiries,
  boostStartsAt: promoted ? weeksAgo(1) : null, featuredUntil: null, sponsoredImpressions: 0, boostedImpressions: 0,
});

test("compares per-week rates and stays silent below the minimum sample", () => {
  const promoted = Array.from({ length: 5 }, () => row(true, 40, 4, 2));
  const standard = Array.from({ length: 5 }, () => row(false, 40, 4, 4));
  const proof = compareVisibility([...promoted, ...standard], now);
  assert.deepEqual(proof, { promoted: { adverts: 5, viewsPerWeek: 20, messagesPerWeek: 2 }, standard: { adverts: 5, viewsPerWeek: 10, messagesPerWeek: 1 } });
  assert.equal(compareVisibility([...promoted, ...standard.slice(1)], now), null);
  // Sponsored adverts whose dates were cleared still count through their impressions.
  assert.equal(compareVisibility([...standard.map((r) => ({ ...r, sponsoredImpressions: 3 })), ...standard], now)?.promoted.adverts, 5);
  assert.equal(timesMore(2, 1), 2);
  assert.equal(timesMore(1, 1), null);
  assert.equal(timesMore(1, 0), null);
});

test("visibility email shows real prices, the proof only when there is some, and its sources", () => {
  const { renderVisibilityEmail, renderVisibilityText } = emailRenderer();
  const params = { senderName: "Ayden", intro: "Hello providers.", ctaLabel: "Boost an advert", ctaUrl: "https://www.roomsnow.co.uk/provider/membership", asOf: now };
  const proof = { promoted: { adverts: 6, viewsPerWeek: 30, messagesPerWeek: 3 }, standard: { adverts: 20, viewsPerWeek: 10, messagesPerWeek: 1 } };
  const html = renderVisibilityEmail({ ...params, proof });
  assert.match(html, /get 3&times; the messages/);
  assert.match(html, /8 December 2026/);
  assert.match(html, /&pound;5 each/);
  assert.match(html, /&pound;59 for 30 days/);
  assert.match(html, /£20\/month on Professional/);
  assert.match(html, /spareroom\.co\.uk/);
  assert.match(html, /ofcom\.org\.uk/);
  const empty = renderVisibilityEmail({ ...params, proof: null });
  assert.doesNotMatch(empty, /Our own numbers/);
  const text = renderVisibilityText({ ...params, proof });
  assert.match(text, /6 live adverts\): 3 messages/);
  assert.doesNotMatch(text, /&[a-z]+;|<[a-z]/);
});
