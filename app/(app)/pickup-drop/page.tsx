import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { isException, STATUS_LABEL, time, todayIST, type PdRow } from "@/lib/report";

type Search = { date?: string; shift?: "AM" | "PM"; route?: string; only?: string; q?: string };

/** Pickup & drop report. "All buses" = bus summary + exceptions; one bus = every student on it. */
export default async function PickupDrop({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const date = sp.date ?? todayIST();
  const shift = sp.shift === "PM" ? "PM" : "AM";
  const db = await supabaseServer();
  let query = db.from("v_pickup_drop").select("*").eq("trip_date", date).eq("shift", shift).order("route_no").order("stop_seq", { ascending: shift === "AM" });
  if (sp.route) query = query.eq("route_id", sp.route);
  if (sp.q) query = query.ilike("student_name", `%${sp.q}%`);
  const { data, error } = await query.limit(2000);
  if (error) return <p>Could not load the report: {error.message}</p>;
  const rows = (data ?? []) as PdRow[];

  const byRoute = new Map<string, PdRow[]>();
  rows.forEach((r) => byRoute.set(r.route_id, [...(byRoute.get(r.route_id) ?? []), r]));
  const ex = rows.filter(isException);
  const qs = (o: Partial<Search>) => "?" + new URLSearchParams({ date, shift, ...(sp.route ? { route: sp.route } : {}), ...o } as Record<string, string>).toString();
  const shown = sp.only === "ex" ? ex : rows;

  return (
    <>
      <h1>Pickup & drop report</h1>
      <form className="filters" method="get">
        <input type="date" name="date" defaultValue={date} />
        <select name="shift" defaultValue={shift}><option value="AM">Morning pickup</option><option value="PM">Afternoon drop</option></select>
        <input name="q" placeholder="Find a student" defaultValue={sp.q ?? ""} />
        <button className="btn" type="submit">Show</button>
        <Link className="btn pri" href={`/pickup-drop/export${qs({})}`}>Download Excel</Link>
      </form>
      <div className="stats">
        <div className="stat">Picked up<b>{rows.filter((r) => r.board_at).length} / {rows.length}</b></div>
        <div className="stat">{shift === "AM" ? "Reached school" : "Dropped"}<b>{rows.filter((r) => r.drop_at).length}</b></div>
        <div className="stat">Absent / informed<b>{rows.filter((r) => r.status.includes("absent") || r.status.startsWith("informed")).length}</b></div>
        <div className="stat">Needs attention<b style={{ color: ex.length ? "var(--red)" : undefined }}>{ex.length}</b></div>
      </div>

      {!sp.route && !sp.q ? (
        <section className="panel">
          <h2>Bus by bus</h2>
          <table>
            <thead><tr><th>R</th><th>Bus</th><th>Picked</th><th>{shift === "AM" ? "At school" : "Dropped"}</th><th>First pickup</th><th>Last</th><th>Status</th></tr></thead>
            <tbody>{[...byRoute.values()].map((rr) => {
              const f = rr[0]; const picks = rr.map((r) => r.board_at).filter(Boolean).sort(); const drops = rr.map((r) => r.drop_at).filter(Boolean).sort();
              const bad = rr.filter(isException).length;
              return (
                <tr key={f.route_id}>
                  <td><Link href={qs({ route: f.route_id })}>R{f.route_no}</Link></td><td>{f.reg_no}</td>
                  <td>{picks.length}/{rr.length}</td><td>{drops.length}</td><td>{time(picks[0] ?? null)}</td><td>{time(drops.at(-1) ?? null)}</td>
                  <td>{bad ? <span className="chip bad">{bad} to check</span> : <span className="chip ok">OK</span>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </section>
      ) : null}

      <section className="panel">
        <h2>{sp.route ? `R${rows[0]?.route_no ?? ""} · ${rows[0]?.route_name ?? ""}` : sp.q ? `Matches for “${sp.q}”` : "Needs attention"}</h2>
        {sp.route && <p><Link href={qs({ only: sp.only === "ex" ? "" : "ex" })}>{sp.only === "ex" ? "Show all students" : "Exceptions only"}</Link> · <Link href={`?date=${date}&shift=${shift}`}>All buses</Link></p>}
        <table>
          <thead><tr><th>#</th><th>Student</th><th>Bus</th><th>Stop</th><th>Planned</th><th>{shift === "AM" ? "Picked up" : "Boarded"}</th><th>{shift === "AM" ? "Reached school" : "Dropped"}</th><th>Ride</th><th>Status</th><th>Remarks</th></tr></thead>
          <tbody>{(sp.route || sp.q ? shown : ex).map((r, i) => {
            const [label, tone] = STATUS_LABEL[r.status] ?? [r.status, ""];
            const late = (r.late_min ?? 0) > (shift === "AM" ? 5 : 10) ? `Late by ${r.late_min} min` : "";
            return (
              <tr key={r.student_id + r.trip_id}>
                <td>{i + 1}</td><td><b>{r.student_name}</b> <small>{r.class ?? ""}</small></td><td>R{r.route_no} {r.reg_no}</td><td>{r.stop_name}</td>
                <td>{r.planned_time?.slice(0, 5)}</td><td>{time(r.board_at)} <small>{r.board_source ?? ""}</small></td><td>{time(r.drop_at)} <small>{r.drop_source ?? ""}</small></td>
                <td>{r.ride_min != null ? `${r.ride_min} min` : ""}</td><td><span className={`chip ${tone}`}>{label}</span></td><td>{late}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </section>
    </>
  );
}
