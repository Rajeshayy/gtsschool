import { PT_ITEMS, readDb, todayIST } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function PreTripChecksPage() {
  const db = (await readDb());
  const today = todayIST();
  const checks = db.checks.filter((c) => c.date === today);

  function renderCell(vehicleId: string, shift: "AM" | "PM") {
    const c = checks.find((x) => x.vehicleId === vehicleId && x.shift === shift);
    if (!c) return <span className="chip">Not done</span>;
    const fails = PT_ITEMS.filter((it) => c.items[it.key] === "fail");
    const crit = fails.filter((it) => it.critical);
    if (crit.length > 0) {
      return <span className="chip bad">Blocked: {crit.map((x) => x.label.split(" ")[0]).join(", ")}</span>;
    }
    if (fails.length > 0) {
      return <span className="chip warn">{fails.length} problem(s)</span>;
    }
    const time = new Date(c.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
    return <span className="chip ok">All OK · {time}</span>;
  }

  const allOk = checks.filter((c) => !PT_ITEMS.some((it) => c.items[it.key] === "fail")).length;
  const blocked = checks.filter((c) => PT_ITEMS.some((it) => it.critical && c.items[it.key] === "fail")).length;
  const withProblems = checks.length - allOk - blocked;

  return (
    <>
      <h1>Pre-trip checks</h1>
      <p className="sub">{today} · drivers complete a 13-point safety check before every trip · critical failures block the trip</p>

      <div className="stats">
        <div className="stat"><span>Checks done</span><b>{checks.length}</b></div>
        <div className="stat"><span>All OK</span><b style={{ color: "var(--ok)" }}>{allOk}</b></div>
        <div className="stat"><span>With problems</span><b>{withProblems}</b></div>
        <div className="stat"><span>Trips blocked</span><b style={{ color: blocked ? "var(--red)" : undefined }}>{blocked}</b></div>
      </div>

      <section className="panel">
        <table>
          <thead>
            <tr><th>Bus</th><th>Driver</th><th>Morning</th><th>Afternoon</th><th>Notes</th></tr>
          </thead>
          <tbody>
            {db.vehicles.map((v) => {
              const drv = db.drivers.find((d) => d.id === v.driverId);
              const am = checks.find((c) => c.vehicleId === v.id && c.shift === "AM");
              const pm = checks.find((c) => c.vehicleId === v.id && c.shift === "PM");
              const notes = [am?.note, pm?.note].filter(Boolean).join(" · ");
              return (
                <tr key={v.id}>
                  <td><span className="plate">{v.regNo}</span></td>
                  <td>{drv?.name || "—"}</td>
                  <td>{renderCell(v.id, "AM")}</td>
                  <td>{renderCell(v.id, "PM")}</td>
                  <td className="muted">{notes || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <h2 style={{ marginBottom: 10 }}>The 13-point safety checklist</h2>
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          {PT_ITEMS.map((it) => (
            <span key={it.key} className={`chip ${it.critical ? "bad" : ""}`}>
              {it.label}{it.critical ? " · critical" : ""}
            </span>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
          Problems with lights, horn, CCTV, GPS, brakes, tyres, doors, governor, or cleanliness automatically open a repair job in Fuel &amp; maintenance.
        </p>
      </section>
    </>
  );
}
