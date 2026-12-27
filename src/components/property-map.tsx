"use client";

import type L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { metresForWalk, nearbyPlaces, PLACE_TYPES, walkMinutes, type Place, type PlaceType } from "@/lib/nearby-places";
import { addBaseMap } from "./base-map";

// Line icons on a 24 by 24 grid, used in the map pins, the buttons and the list.
const ICONS: Record<PlaceType, string> = {
  BUS: "M6 4h12a2 2 0 0 1 2 2v11H4V6a2 2 0 0 1 2-2ZM4 11h16M7 17v3M17 17v3M8 14h.01M16 14h.01",
  TRAIN: "M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM5 10h14M9 13.5h.01M15 13.5h.01M8.5 17 6 21M15.5 17 18 21",
  SHOP: "M3 4h2l2.5 11h10L20 7.5H6M9 19.5h.01M16 19.5h.01",
  PHARMACY: "M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5Z",
  HEALTH: "M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20ZM8 12h2l1.5-2.5 2 4L15 12h1.5",
  JOB: "M4 8h16v11H4ZM9 8V5h6v3M4 13h16",
  PARK: "M12 3 6 11h3l-4 6h14l-4-6h3ZM12 17v4",
  LIBRARY: "M12 7C10 5.3 7 5 4 5v13c3 0 6 .3 8 2 2-1.7 5-2 8-2V5c-3 0-6 .3-8 2ZM12 7v13",
};
const TYPES = Object.keys(PLACE_TYPES) as PlaceType[];

const iconSvg = (type: PlaceType) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[type]}"/></svg>`;
const Icon = ({ type }: { type: PlaceType }) => (
  <span className={`place-icon place--${type.toLowerCase()}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[type]} /></svg></span>
);

const HOME_PIN = `<span class="home-pin" aria-hidden="true"><span class="home-pin-glow"></span><svg viewBox="0 0 48 58"><path class="home-pin-body" d="M24 56C16 45 3 37 3 23a21 21 0 0 1 42 0c0 14-13 22-21 33Z"/><path class="home-pin-house" d="M24 10 11 21.5h3.5V34h19V21.5H37Z"/><path class="home-pin-window" d="M20 23h8v11h-8Z"/></svg></span>`;

export function PropertyMap({
  latitude,
  longitude,
  title,
  approximate,
}: {
  latitude: number;
  longitude: number;
  title: string;
  approximate: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<Place, L.Marker>());
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [filter, setFilter] = useState<PlaceType | null>(null);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const controller = new AbortController();
    const pins = markers.current;
    let removeBase: (() => void) | undefined;

    const start = async () => {
      // Leaflet touches `window` as it loads, so it can't be a normal import.
      const { default: Leaflet } = await import("leaflet");
      if (controller.signal.aborted) return;
      const home: [number, number] = [latitude, longitude];
      const instance = Leaflet.map(element, { center: home, zoom: 15, maxZoom: 19, scrollWheelZoom: false });
      map.current = instance;
      removeBase = addBaseMap(Leaflet, instance);

      for (const minutes of [5, 10]) {
        const radius = metresForWalk(minutes);
        Leaflet.circle(home, { radius, className: "walk-ring", interactive: false }).addTo(instance);
        Leaflet.marker([latitude + radius / 111_320, longitude], {
          interactive: false,
          keyboard: false,
          zIndexOffset: 500,
          icon: Leaflet.divIcon({ className: "", html: `<span class="walk-ring-label">${minutes} min walk</span>`, iconSize: [84, 20], iconAnchor: [42, 10] }),
        }).addTo(instance);
      }
      if (approximate) Leaflet.circle(home, { radius: 120, className: "home-area", interactive: false }).addTo(instance);
      Leaflet.marker(home, {
        title: approximate ? `${title} (approximate area)` : title,
        zIndexOffset: 1000,
        icon: Leaflet.divIcon({ className: "", html: HOME_PIN, iconSize: [48, 58], iconAnchor: [24, 57] }),
      }).addTo(instance);

      try {
        const found = await nearbyPlaces(latitude, longitude, controller.signal);
        if (controller.signal.aborted) return;
        for (const place of found) {
          const popup = document.createElement("div");
          const name = document.createElement("strong");
          name.textContent = place.name;
          const detail = document.createElement("div");
          detail.textContent = `${PLACE_TYPES[place.type].one} · about ${walkMinutes(place.metres)} min walk`;
          const directions = document.createElement("a");
          directions.href = `https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=${latitude},${longitude}&destination=${place.latitude},${place.longitude}`;
          directions.target = "_blank";
          directions.rel = "noopener";
          directions.textContent = "Walking directions";
          popup.append(name, detail, directions);
          pins.set(
            place,
            Leaflet.marker([place.latitude, place.longitude], {
              title: place.name,
              icon: Leaflet.divIcon({
                className: "",
                html: `<span class="place-pin place--${place.type.toLowerCase()}">${iconSvg(place.type)}</span>`,
                iconSize: [34, 40],
                iconAnchor: [17, 40],
                popupAnchor: [0, -36],
              }),
            }).bindPopup(popup),
          );
        }
        setPlaces(found);
      } catch {
        if (!controller.signal.aborted) setPlaces([]);
      }
    };

    // The map is well down the page, so it only loads as someone gets near it.
    const nearScreen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        nearScreen.disconnect();
        void start();
      },
      { rootMargin: "400px" },
    );
    nearScreen.observe(element);

    return () => {
      nearScreen.disconnect();
      controller.abort();
      removeBase?.();
      map.current?.remove();
      map.current = null;
      pins.clear();
      setPlaces(null);
    };
  }, [approximate, latitude, longitude, title]);

  // The chosen kind of place, or the closest two of each so pins don't pile up.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const shown: Partial<Record<PlaceType, number>> = {};
    markers.current.forEach((marker, place) => {
      shown[place.type] = (shown[place.type] ?? 0) + 1;
      if (filter ? place.type === filter : shown[place.type]! <= 2) marker.addTo(instance);
      else marker.remove();
    });
  }, [places, filter]);

  // Everything of the chosen kind, or the closest one of each kind.
  const listed = places?.filter((place, i) => (filter ? place.type === filter : places.findIndex((p) => p.type === place.type) === i)) ?? [];

  function choose(type: PlaceType | null) {
    setFilter(type);
    map.current?.closePopup();
    const points = places?.filter((place) => place.type === type).map((place) => [place.latitude, place.longitude] as [number, number]) ?? [];
    if (type) map.current?.fitBounds([[latitude, longitude], ...points], { padding: [50, 50], maxZoom: 16 });
    else map.current?.setView([latitude, longitude], 15);
  }

  function show(place: Place) {
    map.current?.setView([place.latitude, place.longitude], 16);
    markers.current.get(place)?.openPopup();
  }

  return (
    <div>
      {places && places.length > 0 && (
        <div className="flex gap-2 overflow-x-auto border-b border-line p-3" role="group" aria-label="Choose what to show on the map">
          <button type="button" aria-pressed={!filter} onClick={() => choose(null)} className="place-filter">Everything</button>
          {TYPES.filter((type) => places.some((place) => place.type === type)).map((type) => (
            <button key={type} type="button" aria-pressed={filter === type} onClick={() => choose(type)} className="place-filter">
              <Icon type={type} />
              {PLACE_TYPES[type].label}
            </button>
          ))}
        </div>
      )}
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_260px]">
        <div
          ref={container}
          role="region"
          className="isolate h-[360px] w-full md:h-[460px]"
          aria-label={`Map showing ${approximate ? "the approximate area for" : "the location of"} ${title} and nearby places`}
        />
        <div className="border-t border-line md:max-h-[460px] md:overflow-y-auto md:border-l md:border-t-0">
          <h3 className="px-4 pt-4 text-[16px]">{filter ? PLACE_TYPES[filter].label : "What's nearby"}</h3>
          {places === null ? (
            <p className="px-4 py-3 text-[14px] text-ink-soft">Finding useful places…</p>
          ) : places.length === 0 ? (
            <p className="px-4 py-3 text-[14px] text-ink-soft">We couldn&apos;t list nearby places for this address.</p>
          ) : (
            <ul className="p-2">
              {listed.map((place) => (
                <li key={`${place.type}${place.latitude}${place.longitude}`}>
                  <button type="button" onClick={() => show(place)} className="flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2 py-1.5 text-left hover:bg-paper-sunk">
                    <Icon type={place.type} />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold text-ink">{place.name}</span>
                      <span className="block text-[13px] text-ink-soft">About {walkMinutes(place.metres)} min walk</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
