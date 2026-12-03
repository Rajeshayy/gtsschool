import { getSupervisorWorkspace } from "@/lib/transport/supervisor";
import { PageTitle, Status, schoolDate, schoolTime } from "../WorkspaceView";
import { RefreshWorkspace } from "../RefreshWorkspace";
import styles from "../supervisor.module.css";

export default async function RouteMonitoringPage() {
  const { routes, date, checkedAt } = await getSupervisorWorkspace();
  return <div className={styles.stack}>
    <PageTitle title="Route Monitoring" description={`Trip status and scheduled timings for ${schoolDate(date)}.`}><RefreshWorkspace auto /></PageTitle>
    <p className={styles.updateTime}>Last refreshed at <time dateTime={checkedAt}>{schoolTime(checkedAt)}</time> IST</p>
    {routes.length ? <div className={styles.routeGrid}>{routes.map(route => <article className={styles.routeCard} key={route.id}>
      <header className={styles.panelHeading}><div><p className={styles.routeCode}>{route.code}</p><h2>{route.name}</h2></div><Status value={route.active ? "Active" : "Inactive"} /></header>
      <p className={styles.routePath}>{route.start || "Start pending"} <span aria-hidden="true">→</span> {route.end || "Destination pending"}</p>
      <p className={styles.routeMeta}>{route.stopCount} {route.stopCount === 1 ? "stop" : "stops"} · {route.bus === "Unassigned" ? "Bus unassigned" : `Assigned bus ${route.bus}`}</p>
      {route.trips.length ? <ul className={styles.tripList}>{route.trips.map(trip => <li key={trip.id}>
        <div><strong>{trip.shift} trip</strong><small>{trip.bus} · {[trip.departure, trip.arrival].filter(Boolean).join(" → ") || "Time pending"}</small></div>
        <Status value={trip.status} />
      </li>)}</ul> : <p className={styles.routeEmpty}>No trips recorded today.</p>}
    </article>)}</div> : <p className={styles.empty}>No routes have been added for this school.</p>}
  </div>;
}
