import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { TILE_HOST } from "./map-style";

export type PlaceType = "BUS" | "TRAIN" | "SHOP" | "PHARMACY" | "HEALTH" | "JOB" | "PARK" | "LIBRARY";
export type Place = { type: PlaceType; name: string; latitude: number; longitude: number; metres: number };

/** Order here is the order of the filter buttons. `limit` keeps the map readable. */
export const PLACE_TYPES: Record<PlaceType, { label: string; one: string; limit: number; subclasses: string[] }> = {
  BUS: { label: "Buses", one: "Bus stop", limit: 6, subclasses: ["bus_stop", "bus_station"] },
  TRAIN: { label: "Trains and trams", one: "Station", limit: 3, subclasses: ["station", "halt", "tram_stop"] },
  SHOP: { label: "Food shops", one: "Food shop", limit: 6, subclasses: ["supermarket", "convenience", "greengrocer"] },
  PHARMACY: { label: "Pharmacies", one: "Pharmacy", limit: 4, subclasses: ["pharmacy", "chemist"] },
  HEALTH: { label: "GPs and hospitals", one: "Health centre", limit: 4, subclasses: ["doctors", "clinic", "hospital"] },
  JOB: { label: "Job support", one: "Job support", limit: 3, subclasses: ["employment_agency"] },
  PARK: { label: "Parks", one: "Park", limit: 4, subclasses: ["park"] },
  LIBRARY: { label: "Library and community", one: "Community place", limit: 4, subclasses: ["library", "community_centre"] },
};

const MAX_METRES = 2000;
const ZOOM = 14;

export function metresBetween(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(a));
}

/** Streets are not straight lines: allow 30% extra, at an easy 80 metres a minute. */
export const walkMinutes = (metres: number) => Math.max(1, Math.round((metres * 1.3) / 80));
export const metresForWalk = (minutes: number) => (minutes * 80) / 1.3;

export function placeType(subclass: unknown, name: string): PlaceType | null {
  // "Clinic" also covers beauty and private clinics, which residents aren't looking for.
  if (subclass === "clinic" && !/health centre|medical|surgery/i.test(name)) return null;
  // An unnamed bus stop is still useful; an unnamed shop or park isn't.
  if (!name && subclass !== "bus_stop") return null;
  const match = Object.entries(PLACE_TYPES).find(([, info]) => info.subclasses.includes(String(subclass)));
  return match ? (match[0] as PlaceType) : null;
}

/** The map tile holding a point, plus the eight around it. */
export function tilesAround(latitude: number, longitude: number) {
  const n = 2 ** ZOOM;
  const lat = (latitude * Math.PI) / 180;
  const x = Math.floor(((longitude + 180) / 360) * n);
  const y = Math.floor(((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n);
  return [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ x: x + dx, y: y + dy, z: ZOOM })));
}

/** Nearest first, a few of each kind, without the same place twice (both sides of a road, or two tiles). */
export function pickNearest(places: Place[]) {
  const kept: Place[] = [];
  // A real Jobcentre matters more than the recruitment agency next door.
  const agency = (place: Place) => Number(place.type === "JOB" && !/job ?centre/i.test(place.name));
  const near = places.filter((place) => place.metres <= MAX_METRES);
  for (const place of near.sort((a, b) => agency(a) - agency(b) || a.metres - b.metres)) {
    const same = kept.filter((other) => other.type === place.type);
    if (same.length >= PLACE_TYPES[place.type].limit) continue;
    if (same.some((other) => other.name === place.name && metresBetween(other.latitude, other.longitude, place.latitude, place.longitude) < 200)) continue;
    kept.push(place);
  }
  return kept;
}

/**
 * Reads places from the same map tiles the map itself draws, in the visitor's
 * browser, so there is no separate places service to pay for or be blocked by.
 */
export async function nearbyPlaces(latitude: number, longitude: number, signal: AbortSignal): Promise<Place[]> {
  const index = await fetch(`${TILE_HOST}/planet`, { signal });
  if (!index.ok) throw new Error(`Map data returned ${index.status}`);
  const { tiles: [url] } = (await index.json()) as { tiles: string[] };
  const found = await Promise.all(
    tilesAround(latitude, longitude).map(async ({ x, y, z }) => {
      const response = await fetch(url.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)), { signal });
      if (!response.ok) throw new Error(`Map tile returned ${response.status}`);
      const layer = new VectorTile(new PbfReader(await response.arrayBuffer())).layers.poi;
      const places: Place[] = [];
      for (let i = 0; i < (layer?.length ?? 0); i++) {
        const feature = layer.feature(i);
        const name = String(feature.properties.name ?? "");
        const type = placeType(feature.properties.subclass, name);
        if (!type) continue;
        const { geometry } = feature.toGeoJSON(x, y, z);
        if (geometry.type !== "Point") continue;
        const [lng, lat] = geometry.coordinates;
        places.push({ type, name: name || PLACE_TYPES[type].one, latitude: lat, longitude: lng, metres: metresBetween(latitude, longitude, lat, lng) });
      }
      return places;
    }),
  );
  return pickNearest(found.flat());
}
