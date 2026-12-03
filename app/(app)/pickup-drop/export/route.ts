import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { STATUS_LABEL, time, todayIST, type PdRow } from "@/lib/report";

/** CSV (opens in Excel) of the pickup & drop report for one date and trip. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const date = p.get("date") ?? todayIST();
  const shift = p.get("shift") === "PM" ? "PM" : "AM";
  const db = await supabaseServer();
  let q = db.from("v_pickup_drop").select("*").eq("trip_date", date).eq("shift", shift).order("route_no").order("stop_seq");
  if (p.get("route")) q = q.eq("route_id", p.get("route")!);
  const { data, error } = await q.limit(5000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const cell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ["S.No", "R No", "Route", "Bus", "Student", "Class", "Stop", "Planned", shift === "AM" ? "Picked up" : "Boarded", "Pickup mode", shift === "AM" ? "Reached school" : "Dropped", "Drop mode", "Ride (min)", "Status", "Late (min)"];
  const lines = ((data ?? []) as PdRow[]).map((r, i) => [i + 1, r.route_no, r.route_name, r.reg_no, r.student_name, r.class, r.stop_name, r.planned_time?.slice(0, 5), time(r.board_at), r.board_source, time(r.drop_at), r.drop_source, r.ride_min, STATUS_LABEL[r.status]?.[0] ?? r.status, r.late_min || ""]);
  const csv = "﻿" + [[`Pickup & drop report – The Premia Academy – ${date} – ${shift === "AM" ? "Morning pickup" : "Afternoon drop"}`], head, ...lines].map((l) => l.map(cell).join(",")).join("\n");
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="pickup_drop_${date}_${shift}.csv"` } });
}
