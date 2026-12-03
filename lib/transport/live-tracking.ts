export const FLEET_TRACKING_API = "/api/tracking/buses";
export const TRACKING_REFRESH_MS = 5000;
export const TRACKING_TRAIL_LIMIT = 20;

export type MapCoordinate = { lat: number; lng: number };
export type BusPosition = MapCoordinate & { at: string; speed: number; heading: number; source: "gps_device" | "driver_app" };
export type FleetBus = {
  id: string;
  busNumber: string;
  regNo: string;
  driverName: string | null;
  routeName: string | null;
  routeId?: string;
  routeNo?: number;
  geometry?: MapCoordinate[];
  unlocatedStops?: string[];
  points?: string[];
  unassigned?: boolean;
  status: string;
  currentTripStatus: string | null;
  hasLiveGps: boolean;
  lastLocation: BusPosition | null;
  stops: (MapCoordinate & { id: string; name: string })[];
  trail: BusPosition[];
};

export function isMapCoordinate({ lat, lng }: MapCoordinate) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    Number.isFinite(lng) && Math.abs(lng) <= 180;
}
