import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";

/**
 * The RoomsNow map look, drawn from OpenMapTiles vector data hosted by
 * OpenFreeMap (free for commercial use, no key). Shops and bus stops are left
 * out on purpose: the advert map draws its own markers for those.
 */
export const TILE_HOST = "https://tiles.openfreemap.org";
export const VECTOR_ATTRIBUTION =
  '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const LIGHT = {
  land: "#f3f6fa", built: "#e9eff6", green: "#cfe9d6", wood: "#bfe0c9", water: "#a9d3f5", waterLine: "#8fc4ee",
  building: "#dbe4ee", buildingLine: "#c9d5e2", civic: "#fbeed6",
  roadCase: "#cfdbe8", road: "#ffffff", main: "#ffe6b3", mainCase: "#f0c56d", motorway: "#f8c765", motorwayCase: "#dca23a",
  path: "#b9c8d8", rail: "#9fb0c3",
  text: "#33445c", place: "#0f4f87", halo: "#ffffff", waterText: "#2f74ab", parkText: "#2f7a4f",
};
const DARK: typeof LIGHT = {
  land: "#111b2a", built: "#142031", green: "#16342d", wood: "#173a30", water: "#123c5f", waterLine: "#1b4d78",
  building: "#1e2d42", buildingLine: "#2a3c55", civic: "#2b2c33",
  roadCase: "#0c1420", road: "#2c3e57", main: "#7a6130", mainCase: "#0c1420", motorway: "#a87d2c", motorwayCase: "#0c1420",
  path: "#33475f", rail: "#42566f",
  text: "#c3d0e0", place: "#8ecaff", halo: "#0d141f", waterText: "#7db8e8", parkText: "#83c9a0",
};

const byZoom = (...stops: number[]) =>
  ["interpolate", ["exponential", 1.5], ["zoom"], ...stops] as unknown as ExpressionSpecification;
const isClass = (...classes: string[]) => ["in", ["get", "class"], ["literal", classes]] as ExpressionSpecification;
const NAME = ["coalesce", ["get", "name:en"], ["get", "name"]] as ExpressionSpecification;

export function roomsNowMapStyle(dark: boolean): StyleSpecification {
  const c = dark ? DARK : LIGHT;
  const source = "map";
  const halo = { "text-halo-color": c.halo, "text-halo-width": 1.6 };
  const road = (id: string, classes: string[], minzoom: number, casing: string, fill: string, stops: number[]): LayerSpecification[] => {
    const wider = stops.map((n, i) => (i % 2 ? n + 2 : n));
    const shared = { type: "line" as const, source, "source-layer": "transportation", minzoom, filter: isClass(...classes), layout: { "line-cap": "round" as const, "line-join": "round" as const } };
    return [
      { ...shared, id: `${id}-case`, paint: { "line-color": casing, "line-width": byZoom(...wider) } },
      { ...shared, id, paint: { "line-color": fill, "line-width": byZoom(...stops) } },
    ];
  };
  const minor = road("road-minor", ["minor", "service"], 12, c.roadCase, c.road, [12, 0.5, 14, 2.5, 16, 8, 19, 26]);
  const middle = road("road-middle", ["secondary", "tertiary"], 9, c.roadCase, c.road, [9, 0.6, 12, 2, 14, 5, 16, 12, 19, 34]);
  const main = road("road-main", ["trunk", "primary"], 7, c.mainCase, c.main, [7, 0.6, 12, 3, 14, 6, 16, 14, 19, 38]);
  const motorway = road("road-motorway", ["motorway"], 5, c.motorwayCase, c.motorway, [5, 0.8, 12, 4, 14, 7, 16, 16, 19, 42]);
  const roads = [minor, middle, main, motorway];

  return {
    version: 8,
    glyphs: `${TILE_HOST}/fonts/{fontstack}/{range}.pbf`,
    sources: { [source]: { type: "vector", url: `${TILE_HOST}/planet`, attribution: VECTOR_ATTRIBUTION } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": c.land } },
      { id: "built", type: "fill", source, "source-layer": "landuse", filter: isClass("residential", "commercial", "industrial", "retail", "suburb", "neighbourhood"), paint: { "fill-color": c.built } },
      { id: "civic", type: "fill", source, "source-layer": "landuse", filter: isClass("school", "university", "college", "hospital", "library"), paint: { "fill-color": c.civic } },
      { id: "grass", type: "fill", source, "source-layer": "landcover", filter: isClass("grass", "wetland"), paint: { "fill-color": c.green } },
      { id: "pitch", type: "fill", source, "source-layer": "landuse", filter: isClass("pitch", "playground", "cemetery"), paint: { "fill-color": c.green } },
      { id: "wood", type: "fill", source, "source-layer": "landcover", filter: isClass("wood"), paint: { "fill-color": c.wood } },
      { id: "water", type: "fill", source, "source-layer": "water", paint: { "fill-color": c.water } },
      { id: "waterway", type: "line", source, "source-layer": "waterway", layout: { "line-cap": "round" }, paint: { "line-color": c.waterLine, "line-width": byZoom(8, 0.6, 14, 3, 18, 10) } },
      { id: "building", type: "fill", source, "source-layer": "building", minzoom: 13.5, paint: { "fill-color": c.building, "fill-outline-color": c.buildingLine } },
      { id: "path", type: "line", source, "source-layer": "transportation", minzoom: 14, filter: isClass("path", "track"), layout: { "line-cap": "round" }, paint: { "line-color": c.path, "line-width": byZoom(14, 0.8, 18, 3), "line-dasharray": [1, 2] } },
      // Every casing goes under every road, so junctions join up cleanly.
      ...roads.map(([casing]) => casing),
      ...roads.map(([, fill]) => fill),
      { id: "rail", type: "line", source, "source-layer": "transportation", minzoom: 10, filter: isClass("rail", "transit"), paint: { "line-color": c.rail, "line-width": byZoom(10, 0.6, 14, 1.6, 18, 4), "line-dasharray": [4, 2] } },
      { id: "road-name", type: "symbol", source, "source-layer": "transportation_name", minzoom: 13.5, filter: ["!", isClass("path", "track", "rail", "transit")], layout: { "symbol-placement": "line", "text-field": NAME, "text-font": ["Noto Sans Regular"], "text-size": byZoom(13, 10.5, 18, 14) }, paint: { "text-color": c.text, ...halo } },
      { id: "water-name", type: "symbol", source, "source-layer": "waterway", minzoom: 13, layout: { "symbol-placement": "line", "text-field": NAME, "text-font": ["Noto Sans Italic"], "text-size": 11.5 }, paint: { "text-color": c.waterText, ...halo } },
      { id: "park-name", type: "symbol", source, "source-layer": "poi", minzoom: 14, filter: ["==", ["get", "subclass"], "park"], layout: { "text-field": NAME, "text-font": ["Noto Sans Italic"], "text-size": 11.5, "text-max-width": 7, "text-offset": [0, 1.6] }, paint: { "text-color": c.parkText, ...halo } },
      { id: "area-name", type: "symbol", source, "source-layer": "place", minzoom: 10, filter: isClass("suburb", "quarter", "neighbourhood", "village", "hamlet"), layout: { "text-field": NAME, "text-font": ["Noto Sans Bold"], "text-size": byZoom(10, 10.5, 16, 15), "text-max-width": 7, "text-letter-spacing": 0.04 }, paint: { "text-color": c.place, ...halo } },
      { id: "town-name", type: "symbol", source, "source-layer": "place", maxzoom: 14, filter: isClass("city", "town"), layout: { "text-field": NAME, "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 5, ["match", ["get", "class"], "city", 12, 9], 12, ["match", ["get", "class"], "city", 21, 16]], "symbol-sort-key": ["get", "rank"] }, paint: { "text-color": c.place, ...halo } },
    ],
  };
}
