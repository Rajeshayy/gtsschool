export interface RouteMapPoint { x: number; y: number }

export function pointOnRoute(points: RouteMapPoint[], position: number): RouteMapPoint | null {
  if (points.length < 2 || !Number.isFinite(position) || position < 0 || position > 1) return null;
  const lengths = points.slice(1).map((point, i) => Math.hypot(point.x - points[i].x, point.y - points[i].y));
  let remaining = position * lengths.reduce((sum, value) => sum + value, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] ? remaining / lengths[i] : 0;
      return { x: points[i].x + (points[i + 1].x - points[i].x) * t, y: points[i].y + (points[i + 1].y - points[i].y) * t };
    }
    remaining -= lengths[i];
  }
  return null;
}

/** Project a click onto the schematic route, rejecting clicks away from its line. */
export function projectOntoRoute(points: RouteMapPoint[], click: RouteMapPoint, tolerance = 12): number | null {
  if (points.length < 2 || !Number.isFinite(click.x) || !Number.isFinite(click.y)) return null;
  const lengths = points.slice(1).map((point, i) => Math.hypot(point.x - points[i].x, point.y - points[i].y));
  const total = lengths.reduce((sum, value) => sum + value, 0);
  if (!total) return null;
  let travelled = 0;
  let closest = Infinity;
  let position = 0;
  for (let i = 0; i < lengths.length; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const t = lengths[i] ? Math.max(0, Math.min(1, ((click.x - points[i].x) * dx + (click.y - points[i].y) * dy) / (lengths[i] * lengths[i]))) : 0;
    const distance = Math.hypot(click.x - points[i].x - t * dx, click.y - points[i].y - t * dy);
    if (distance < closest) { closest = distance; position = (travelled + t * lengths[i]) / total; }
    travelled += lengths[i];
  }
  return closest <= tolerance ? Math.round(position * 10000) / 10000 : null;
}
