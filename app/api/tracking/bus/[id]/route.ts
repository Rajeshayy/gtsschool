import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { isTripActiveNow, readDb, todayIST } from "@/lib/db";
import { enrichBus } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

function normPhone(p?: string | null): string {
  return (p || "").replace(/\D/g, "").slice(-10);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, ["transport_admin", "admin", "driver", "parent"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const db = (await readDb());
  const vehicle = db.vehicles.find((v) => v.id === id);
  if (!vehicle) return jsonErr(req, "Bus not found", 404);

  if (auth.user.role === "driver" && auth.user.vehicleId && auth.user.vehicleId !== id) {
    return jsonErr(req, "Forbidden: can only track your assigned vehicle.", 403);
  }

  if (auth.user.role === "parent") {
    const up = normPhone(auth.user.phone);
    const myRouteIds = new Set(
      db.students
        .filter(
          (s) =>
            s.active &&
            s.routeId &&
            (s.parentUserId === auth.user.id || (up.length === 10 && normPhone(s.parentPhone) === up))
        )
        .map((s) => s.routeId as string)
    );
    const today = todayIST();
    const childBusActive = db.trips.some(
      (t) =>
        t.date === today &&
        t.vehicleId === id &&
        myRouteIds.has(t.routeId) &&
        isTripActiveNow(t)
    );
    if (!childBusActive) {
      return jsonErr(
        req,
        "Bus live location is available only while your child's trip is actively running.",
        403
      );
    }
  }

  const bus = enrichBus(vehicle, db);
  const route = db.routes.find((r) => r.id === bus.routeId) || null;
  const recentTrail = (db.trackingLogs || [])
    .filter((pt) => pt.vehicleId === id)
    .slice(-20)
    .reverse();

  return jsonOk(req, {
    bus: {
      ...bus,
      waitingForGps: !bus.hasLiveGps,
      stops: route?.stops || [],
    },
    recentTrail,
  });
}
