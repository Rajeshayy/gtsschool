import { readDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  const db = (await readDb());
  const reports = [...db.reports].sort((a, b) => a.date.localeCompare(b.date));
  const [sh, sm] = db.school.startTime.split(":").map(Number);
  const startMins = sh * 60 + sm;

  const dayMetrics = reports.map((rep) => {
    let tot = 0;
    let pre = 0;
    let late = 0;
    rep.rows.forEach((r) => {
      tot += r.totalStudents;
      pre += r.presentStudents;
      const [ah, am] = (r.arrivalTime || "07:50").split(":").map(Number);
      if (ah * 60 + am > startMins) late++;
    });
    const attPct = tot > 0 ? Math.round((pre / tot) * 100) : 100;
    const onTimePct = rep.rows.length > 0 ? Math.round(((rep.rows.length - late) / rep.rows.length) * 100) : 100;
    return { date: rep.date, attPct, onTimePct, late };
  });

  const avgAtt = dayMetrics.length ? Math.round(dayMetrics.reduce((s, d) => s + d.attPct, 0) / dayMetrics.length) : 0;
  const avgOnTime = dayMetrics.length ? Math.round(dayMetrics.reduce((s, d) => s + d.onTimePct, 0) / dayMetrics.length) : 0;
  const totalLate = dayMetrics.reduce((s, d) => s + d.late, 0);

  const lateByRoute = new Map<string, number>();
  reports.forEach((rep) => {
    rep.rows.forEach((r) => {
      const [ah, am] = (r.arrivalTime || "07:50").split(":").map(Number);
      if (ah * 60 + am > startMins) {
        lateByRoute.set(r.routeName, (lateByRoute.get(r.routeName) || 0) + 1);
      }
    });
  });

  const W = 580;
  const H = 180;
  const pad = { l: 36, r: 16, t: 16, b: 26 };
  const pts = dayMetrics.map((d, i) => {
    const x = pad.l + (dayMetrics.length > 1 ? (i * (W - pad.l - pad.r)) / (dayMetrics.length - 1) : 0);
    const y = pad.t + (H - pad.t - pad.b) * (1 - d.onTimePct / 100);
    return { x, y, ...d };
  });
  const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  return (
    <>
      <h1>Insights &amp; performance trends</h1>
      <p className="sub">Last {dayMetrics.length} school days · On-time arrival target: before {db.school.startTime}</p>

      <div className="stats">
        <div className="stat"><span>Avg on-time arrival</span><b style={{ color: "var(--ok)" }}>{avgOnTime}%</b></div>
        <div className="stat"><span>Avg student attendance</span><b>{avgAtt}%</b></div>
        <div className="stat"><span>Late bus arrivals</span><b style={{ color: totalLate > 0 ? "var(--red)" : undefined }}>{totalLate}</b></div>
        <div className="stat"><span>Saved daily reports</span><b>{reports.length}</b></div>
      </div>

      <div className="grid">
        <section className="panel">
          <h2 style={{ marginBottom: 10 }}>Daily on-time % trend</h2>
          {pts.length >= 2 ? (
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }}>
              {[0, 50, 100].map((v) => {
                const y = pad.t + (H - pad.t - pad.b) * (1 - v / 100);
                return (
                  <g key={v}>
                    <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="var(--line)" />
                    <text x={pad.l - 6} y={y + 4} textAnchor="end" fontSize="10.5" fill="var(--muted)">{v}%</text>
                  </g>
                );
              })}
              <path d={pathD} fill="none" stroke="var(--blue)" strokeWidth="2.5" />
              {pts.map((p) => (
                <circle key={p.date} cx={p.x} cy={p.y} r="3.5" fill="#fff" stroke="var(--blue)" strokeWidth="2">
                  <title>{`${p.date}: ${p.onTimePct}% on-time`}</title>
                </circle>
              ))}
            </svg>
          ) : (
            <p className="muted">Not enough saved daily reports yet.</p>
          )}
        </section>

        <section className="panel">
          <h2 style={{ marginBottom: 10 }}>Late arrivals by route</h2>
          {lateByRoute.size === 0 ? (
            <p className="muted">Zero late arrivals across all saved reports.</p>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {[...lateByRoute.entries()].map(([name, count]) => (
                <div key={name}>
                  <div className="row between" style={{ fontSize: 13 }}>
                    <span>{name}</span>
                    <b>{count} late</b>
                  </div>
                  <div style={{ height: 8, background: "var(--sunk)", borderRadius: 99, marginTop: 4 }}>
                    <div style={{ height: "100%", width: `${Math.min(100, count * 20)}%`, background: "var(--red)", borderRadius: 99 }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
