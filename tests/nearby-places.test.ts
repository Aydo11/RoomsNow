import assert from "node:assert/strict";
import test from "node:test";
import { metresBetween, pickNearest, placeType, tilesAround, walkMinutes, type Place } from "../src/lib/nearby-places";

const place = (over: Partial<Place>): Place => ({ type: "SHOP", name: "Shop", latitude: 52.48, longitude: -1.89, metres: 100, ...over });

test("map data is sorted into the kinds of place residents need", () => {
  assert.equal(placeType("bus_stop", ""), "BUS");
  assert.equal(placeType("employment_agency", "Jobcentre Plus"), "JOB");
  assert.equal(placeType("nightclub", "Club"), null);
  assert.equal(placeType(undefined, "Somewhere"), null);
  assert.equal(placeType("clinic", "Laser Lipo"), null);
  assert.equal(placeType("clinic", "Soho Road Health Centre"), "HEALTH");
  assert.equal(placeType("park", ""), null);
});

test("nine tiles cover the area around an address", () => {
  const tiles = tilesAround(52.4797, -1.9027);
  assert.equal(tiles.length, 9);
  assert.deepEqual(tiles[4], { x: 8105, y: 5376, z: 14 });
});

test("nearest places come first, without repeats, far ones or too many", () => {
  const picked = pickNearest([
    place({ name: "Far", metres: 5000 }),
    place({ name: "Stop", type: "BUS", metres: 60, latitude: 52.4801 }),
    place({ name: "Stop", type: "BUS", metres: 50 }),
    ...Array.from({ length: 10 }, (_, i) => place({ name: `Shop ${i}`, metres: 200 + i })),
  ]);
  assert.equal(picked[0].name, "Stop");
  assert.equal(picked.filter((p) => p.type === "BUS").length, 1);
  assert.equal(picked.filter((p) => p.type === "SHOP").length, 6);
  assert.ok(!picked.some((p) => p.name === "Far"));
});

test("a Jobcentre comes before a closer recruitment agency", () => {
  const picked = pickNearest([place({ type: "JOB", name: "Headhunters", metres: 50 }), place({ type: "JOB", name: "Jobcentre Plus", metres: 400 })]);
  assert.equal(picked[0].name, "Jobcentre Plus");
});

test("distances and walking times are sensible", () => {
  assert.ok(Math.abs(metresBetween(52.48, -1.89, 52.489, -1.89) - 1001) < 5);
  assert.equal(walkMinutes(0), 1);
  assert.equal(walkMinutes(615), 10);
});
