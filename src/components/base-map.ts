import "leaflet/dist/leaflet.css";
import "maplibre-gl/dist/maplibre-gl.css";
import type L from "leaflet";
import { roomsNowMapStyle, VECTOR_ATTRIBUTION } from "@/lib/map-style";

const CUSTOM_TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL;
const TILE_ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION || "&copy; OpenStreetMap contributors";

const isDark = () => document.documentElement.dataset.theme === "dark";

/**
 * Puts the RoomsNow street map under a Leaflet map and keeps it in step with
 * light and dark mode. Browsers without WebGL, or a map host that is down, get
 * plain OpenStreetMap pictures instead. Call the returned function just before
 * `map.remove()`.
 */
export function addBaseMap(Leaflet: typeof L, map: L.Map): () => void {
  let removed = false;
  let gl: L.MaplibreGL | undefined;
  const recolour = new MutationObserver(() => gl?.getMaplibreMap()?.setStyle(roomsNowMapStyle(isDark())));

  const pictures = () => {
    if (removed) return;
    recolour.disconnect();
    if (gl) {
      // The street layer can't tidy up after itself if WebGL never started.
      if (!gl.getMaplibreMap()) gl.onRemove = () => gl!.getContainer()?.remove() as never;
      map.removeLayer(gl);
      gl = undefined;
    }
    Leaflet.tileLayer(CUSTOM_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map);
  };

  const streets = async () => {
    const { maplibreGL } = await import("@maplibre/maplibre-gl-leaflet");
    if (removed) return;
    gl = maplibreGL({ style: roomsNowMapStyle(isDark()), attributionControl: { customAttribution: VECTOR_ATTRIBUTION } });
    gl.addTo(map);
    const glMap = gl.getMaplibreMap();
    // Only the first load decides: a tile lost later just leaves a gap. The
    // timeout lets MapLibre finish its own error handling before we remove it.
    const failed = () => { glMap.off("error", failed); setTimeout(pictures, 0); };
    glMap.on("error", failed);
    glMap.once("load", () => glMap.off("error", failed));
    recolour.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  };

  if (CUSTOM_TILE_URL) pictures();
  else streets().catch(pictures);

  return () => {
    removed = true;
    recolour.disconnect();
  };
}
