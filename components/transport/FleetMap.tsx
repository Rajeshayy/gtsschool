"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import Image from "next/image";
import { type FleetBus, type MapCoordinate } from "@/lib/transport/live-tracking";
import styles from "./live-tracking.module.css";

const TILE_SIZE = 256;
const MAX_ZOOM = 18;
const MIN_ZOOM = 2;
const CENTER = { lat: 17.38, lng: 78.40 };
type Point = { x: number; y: number };
type View = { center: Point; zoom: number };
type MapSize = { width: number; height: number };

function project({ lat, lng }: MapCoordinate): Point {
  const angle = Math.max(-85.051129, Math.min(85.051129, lat)) * Math.PI / 180;
  return { x: (lng + 180) / 360, y: (1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2 };
}

function fit(points: MapCoordinate[], { width, height }: MapSize): View {
  if (!points.length) return { center: project(CENTER), zoom: 12 };
  const coords = points.map(project);
  const xs = coords.map(point => point.x);
  const ys = coords.map(point => point.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max((right - left) / Math.max(1, width - 84), (bottom - top) / Math.max(1, height - 84));
  const zoom = span ? Math.floor(Math.log2(1 / (TILE_SIZE * span))) : 15;
  return { center: { x: (left + right) / 2, y: (top + bottom) / 2 }, zoom: Math.max(MIN_ZOOM, Math.min(16, zoom)) };
}

function visibleTiles(origin: Point, size: MapSize, zoom: number) {
  const count = 2 ** zoom;
  const tiles: { key: string; url: string; left: number; top: number }[] = [];
  for (let row = Math.max(0, Math.floor(origin.y / TILE_SIZE)); row <= Math.min(count - 1, Math.floor((origin.y + size.height) / TILE_SIZE)); row++) {
    for (let column = Math.floor(origin.x / TILE_SIZE); column <= Math.floor((origin.x + size.width) / TILE_SIZE); column++) {
      const wrapped = ((column % count) + count) % count;
      tiles.push({
        key: `${zoom}/${column}/${row}`,
        url: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${row}.png`,
        left: column * TILE_SIZE - origin.x,
        top: row * TILE_SIZE - origin.y,
      });
    }
  }
  return tiles;
}

const routeColors = ["#1d4ed8", "#b91c1c", "#047857", "#7e22ce"];
const routeColor = (bus: FleetBus) => routeColors[((bus.routeNo ?? 1) - 1) % routeColors.length];
const routePath = (bus: FleetBus) => bus.geometry && bus.geometry.length > 1 ? bus.geometry : bus.stops;

function coordinatesFor(bus: FleetBus) {
  return [...routePath(bus), ...bus.stops, ...(bus.lastLocation ? [bus.lastLocation] : [])];
}

export function FleetMap({ buses, selected, select }: { buses: FleetBus[]; selected: FleetBus | null; select: (id: string) => void }) {
  const surface = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<MapSize>({ width: 0, height: 0 });
  const [customView, setCustomView] = useState<(View & { selection: string | null }) | null>(null);
  const drag = useRef<{ start: Point; center: Point } | null>(null);
  const selection = selected?.id ?? null;

  useEffect(() => {
    const element = surface.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const focusPoints = selected ? [...coordinatesFor(selected), ...selected.trail] : buses.flatMap(coordinatesFor);
  const view = customView?.selection === selection ? customView : fit(focusPoints, size);
  const worldSize = TILE_SIZE * 2 ** view.zoom;
  const origin = { x: view.center.x * worldSize - size.width / 2, y: view.center.y * worldSize - size.height / 2 };
  const position = (coordinate: MapCoordinate) => {
    const point = project(coordinate);
    return { x: point.x * worldSize - origin.x, y: point.y * worldSize - origin.y };
  };
  const line = (points: MapCoordinate[]) => points.map(point => {
    const { x, y } = position(point);
    return `${x},${y}`;
  }).join(" ");
  const routeLines = buses.filter(bus => routePath(bus).length > 1);

  function beginDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest("button,a,[role=button]"))) return;
    drag.current = { start: { x: event.clientX, y: event.clientY }, center: view.center };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveMap(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const { start, center } = drag.current;
    setCustomView({
      selection, zoom: view.zoom,
      center: {
        x: Math.max(0, Math.min(1, center.x - (event.clientX - start.x) / worldSize)),
        y: Math.max(0, Math.min(1, center.y - (event.clientY - start.y) / worldSize)),
      },
    });
  }

  return <div ref={surface} className={styles.map} role="region" aria-label="Bus positions and routes"
    onPointerDown={beginDrag} onPointerMove={moveMap}
    onLostPointerCapture={() => { drag.current = null; }}>
    {!!size.width && <>
      <div className={styles.tiles} aria-hidden="true">
        {visibleTiles(origin, size, view.zoom).map(tile => (
          <Image key={tile.key} src={tile.url} alt="" draggable={false} width={TILE_SIZE} height={TILE_SIZE} unoptimized loading="eager"
            referrerPolicy="origin" style={{ left: tile.left, top: tile.top }} />
        ))}
      </div>
      <svg className={styles.layers} width={size.width} height={size.height} aria-label="Bus routes and GPS trails">
        {routeLines.map(bus => <polyline key={bus.id} points={line(routePath(bus))} className={styles.planned} style={{ stroke: routeColor(bus), strokeDasharray: bus.geometry?.length ? "none" : undefined, opacity: selected && selected.id !== bus.id ? .5 : 1 }}
          role="button" tabIndex={0} aria-label={`Select ${bus.busNumber} route`}
          onClick={() => select(bus.id)} onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              select(bus.id);
            }
          }} />)}
        {selected && selected.trail.length > 1 && <polyline points={line(selected.trail)} className={styles.trail} />}
        {buses.flatMap(bus => bus.stops.map(stop => {
          const point = position(stop);
          return <circle key={bus.id + stop.id} cx={point.x} cy={point.y} r={5} className={styles.stop} style={{ fill: routeColor(bus) }}><title>{stop.name}</title></circle>;
        }))}
      </svg>
      {buses.map(bus => {
        if (!bus.lastLocation) return null;
        const { x, y } = position(bus.lastLocation);
        if (x < 0 || x > size.width || y < 0 || y > size.height) return null;
        return <button className={styles.pin} key={bus.id} type="button" style={{ left: x, top: y }}
          data-live={bus.hasLiveGps} aria-pressed={selection === bus.id}
          aria-label={`Select ${bus.busNumber}, ${bus.hasLiveGps ? "live GPS" : "last known location"}`}
          onClick={() => select(bus.id)}>{bus.busNumber}</button>;
      })}
    </>}
    <div className={styles.mapControls} aria-label="Map controls" role="group">
      <button type="button" aria-label="Zoom in" disabled={view.zoom >= MAX_ZOOM}
        onClick={() => setCustomView({ ...view, selection, zoom: view.zoom + 1 })}>+</button>
      <button type="button" aria-label="Zoom out" disabled={view.zoom <= MIN_ZOOM}
        onClick={() => setCustomView({ ...view, selection, zoom: view.zoom - 1 })}>−</button>
      <button type="button" onClick={() => setCustomView(null)}>{selected ? "Fit route" : "Fit fleet"}</button>
    </div>
    <a className={styles.attribution} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
      © OpenStreetMap contributors
    </a>
  </div>;
}
