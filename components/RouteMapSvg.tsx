"use client";
import { pointOnRoute, projectOntoRoute } from "@/lib/transport/route-map";

export interface MapStop {
  name: string;
  time?: string;
  lat?: number;
  lng?: number;
}

export function RouteMapSvg({
  stops,
  schoolName = "The Premia Academy",
  busRegNo,
  shift,
  tripStatus,
  progressIndex = -1,
  myStop,
  showBus = false,
  onSelectStop,
  onInvalidSelection,
  startName,
  pickupPoints = [],
  selectedPosition,
  onSelectRoutePosition,
}: {
  stops: MapStop[];
  schoolName?: string;
  busRegNo?: string;
  shift: "AM" | "PM";
  tripStatus: "idle" | "running" | "ended";
  progressIndex?: number;
  myStop?: string;
  showBus?: boolean;
  onSelectStop?: (stopName: string) => void;
  onInvalidSelection?: () => void;
  startName?: string;
  pickupPoints?: { name: string; position: number }[];
  selectedPosition?: number | null;
  onSelectRoutePosition?: (position: number) => void;
}) {
  const ordered = shift === "PM" ? [...stops].reverse() : stops;
  const pts: { label: string; time?: string; isSchool?: boolean; isStart?: boolean; isMine?: boolean }[] = ordered.map((s) => ({
    label: s.name,
    time: s.time,
    isMine: Boolean(myStop && s.name === myStop),
  }));
  if (startName) pts.unshift({ label: startName, isStart: true });

  if (shift === "AM") {
    pts.push({ label: schoolName, isSchool: true });
  } else {
    pts.unshift({ label: schoolName, isSchool: true });
  }

  const W = 620;
  const H = 165;
  const padX = 48;
  const stepX = pts.length > 1 ? (W - padX * 2) / (pts.length - 1) : 0;

  const coords = pts.map((p, i) => ({
    ...p,
    x: padX + i * stepX,
    y: i % 2 === 0 ? 78 : 102,
  }));

  const pathD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.y}`).join(" ");
  const activeIdx =
    tripStatus === "ended"
      ? coords.length - 1
      : tripStatus === "running"
      ? Math.min(Math.max(progressIndex, 0), coords.length - 1)
      : -1;

  const doneCoords = activeIdx >= 0 ? coords.slice(0, activeIdx + 1) : [];
  const doneD = doneCoords.length > 1 ? doneCoords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.y}`).join(" ") : "";
  const busCoord = activeIdx >= 0 ? coords[activeIdx] : coords[0];
  const selectedPoint = selectedPosition != null ? pointOnRoute(coords, selectedPosition) : null;
  const interactive = Boolean(onSelectStop || onSelectRoutePosition);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rmap" role={interactive ? "group" : "img"} aria-label={interactive ? "Route pickup diagram. Click the line or a pickup marker." : "Route stop sequence diagram"} style={onSelectRoutePosition ? { cursor: "crosshair", touchAction: "manipulation" } : undefined} onClick={interactive ? event => {
      if (onSelectRoutePosition) {
        const matrix = event.currentTarget.getScreenCTM();
        if (!matrix) return;
        const point = event.currentTarget.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        const local = point.matrixTransform(matrix.inverse());
        const position = projectOntoRoute(coords, local);
        if (position !== null) { onSelectRoutePosition(position); return; }
      }
      onInvalidSelection?.();
    } : undefined}>
      <rect width={W} height={H} fill="#eef2f6" />
      <path d="M0,45 L620,45 M0,125 L620,125 M160,0 L160,165 M440,0 L440,165" stroke="#fff" strokeWidth="5" />
      <path d={pathD} fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      <path d={pathD} fill="none" stroke="#b7c3d6" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      {doneD && <path d={doneD} fill="none" stroke="#3f5aa3" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />}

      {coords.map((c, i) => {
        const isDone = activeIdx >= i;
        return (
          <g key={`${c.label}-${i}`} style={onSelectStop && !c.isSchool && !c.isStart ? { cursor: "pointer" } : undefined} onClick={onSelectStop && !c.isSchool && !c.isStart ? event => { event.stopPropagation(); onSelectStop(c.label); } : undefined}>
            {onSelectStop && !c.isSchool && !c.isStart && (
              <circle cx={c.x} cy={c.y} r="16" fill={c.isMine ? "#C12C2E" : "#4863AA"} opacity="0.12" />
            )}
            {c.isSchool ? (
              <rect x={c.x - 8} y={c.y - 8} width="16" height="16" rx="4" fill="#4863AA" stroke="#C12C2E" strokeWidth="2" />
            ) : (
              <circle
                cx={c.x}
                cy={c.y}
                r={c.isMine ? 7 : 5.5}
                fill={isDone ? "#3f5aa3" : "#fff"}
                stroke={c.isMine ? "#C12C2E" : isDone ? "#3f5aa3" : "#7e8ca3"}
                strokeWidth={c.isMine ? 3 : 2.5}
              />
            )}
            <text
              x={c.x}
              y={c.y + (i % 2 === 0 ? -15 : 22)}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight={c.isMine || c.isSchool ? 700 : 600}
              fill={c.isMine ? "#C12C2E" : c.isSchool ? "#1f1e1c" : "#33415c"}
            >
              {c.label.length > 20 ? `${c.label.slice(0, 18)}…` : c.label}
            </text>
            {onSelectStop && !c.isSchool && !c.isStart && (
              <circle
                cx={c.x}
                cy={c.y}
                r="22"
                fill="transparent"
                pointerEvents="all"
                role="button"
                tabIndex={0}
                aria-label={`Select pickup: ${c.label}`}
                aria-pressed={Boolean(c.isMine)}
                style={{ cursor: "pointer" }}
                onClick={event => { event.stopPropagation(); onSelectStop(c.label); }}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    event.stopPropagation();
                    onSelectStop(c.label);
                  }
                }}
              ><title>{c.label}</title></circle>
            )}
          </g>
        );
      })}

      {pickupPoints.map(point => {
        const coordinate = pointOnRoute(coords, point.position);
        if (!coordinate) return null;
        const select = () => onSelectStop?.(point.name);
        return <g key={point.name}>
          <circle cx={coordinate.x} cy={coordinate.y} r={myStop === point.name ? 9 : 7} fill={myStop === point.name ? "#C12C2E" : "#4863AA"} stroke="white" strokeWidth="2" pointerEvents="none" />
          {onSelectStop && <circle cx={coordinate.x} cy={coordinate.y} r="22" fill="transparent" pointerEvents="all" role="button" tabIndex={0} aria-label={`Select pickup: ${point.name}`} aria-pressed={myStop === point.name} style={{ cursor: "pointer" }} onClick={event => { event.stopPropagation(); select(); }} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(); } }}><title>{point.name}</title></circle>}
        </g>;
      })}
      {selectedPoint && <g pointerEvents="none"><circle cx={selectedPoint.x} cy={selectedPoint.y} r="13" fill="#C12C2E" opacity="0.2" /><circle cx={selectedPoint.x} cy={selectedPoint.y} r="8" fill="#C12C2E" stroke="white" strokeWidth="3" /></g>}

      {showBus && tripStatus === "running" && busCoord && (
        <g>
          <circle cx={busCoord.x} cy={busCoord.y} r="14" fill="#f7d117" opacity="0.45" />
          <rect x={busCoord.x - 10} y={busCoord.y - 8} width="20" height="16" rx="4" fill="#f7d117" stroke="#0f1b33" strokeWidth="2" />
          {busRegNo && (
            <text x={busCoord.x} y={busCoord.y - 14} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#0f1b33">
              {busRegNo}
            </text>
          )}
        </g>
      )}
    </svg>
  );
}
