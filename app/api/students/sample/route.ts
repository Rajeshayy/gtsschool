import { NextResponse, type NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { readStudentWorkspace, withStudentStorageErrors } from "@/lib/db/student-workspace";
import { studentColumns, studentFieldOrder } from "@/lib/transport/student-import";
import { routePickupNames } from "@/lib/transport/student-pickup";

export const runtime = "nodejs";

async function GETHandler(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;
  const db = await readStudentWorkspace(auth.user);
  const routes = db.routes.filter(route => route.schoolId === auth.user.schoolId && route.active !== false && routePickupNames(route).length);
  const names = ["Aarav Sharma", "Diya Patel", "Arjun Kumar", "Ananya Singh", "Vihaan Gupta", "Ishita Verma", "Aditya Rao", "Kavya Nair", "Reyansh Mehta", "Saanvi Reddy"];
  const rows = names.map((name, index) => {
    const route = routes[index % routes.length];
    const stop = route ? routePickupNames(route)[0] : "";
    return [name, "", String(3 + index % 7), "A", "", "", route?.id || "", "", stop, stop, route ? "Yes" : "No"];
  });
  const csv = [studentFieldOrder.map(key => studentColumns[key]), ...rows]
    .map(row => row.map(value => `"${value.replace(/"/g, '""')}"`).join(",")).join("\r\n");
  return new NextResponse(csv, { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="student-transport-upload.csv"',
    "Cache-Control": "no-store",
  } });
}

export const GET = withStudentStorageErrors(GETHandler);
