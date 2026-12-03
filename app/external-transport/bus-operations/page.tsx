import { getSupervisorWorkspace } from "@/lib/transport/supervisor";
import { PageTitle, Status, signalTime } from "../WorkspaceView";
import { RefreshWorkspace } from "../RefreshWorkspace";
import styles from "../supervisor.module.css";

export default async function BusOperationsPage() {
  const { buses } = await getSupervisorWorkspace();
  return <div className={styles.stack}>
    <PageTitle title="Bus Operations" description="Check vehicle service status, today's trips, and the last reported tracking signal."><RefreshWorkspace auto /></PageTitle>
    {buses.length ? <div className={styles.routeGrid}>{buses.map(bus => <article className={styles.routeCard} key={bus.id}>
      <header className={styles.panelHeading}><div><h2>{bus.label}</h2>{bus.registration !== bus.label && <p className={styles.routeCode}>{bus.registration}</p>}</div><Status value={bus.status} /></header>
      <dl className={styles.busDetails}>
        <div><dt>Driver</dt><dd>{bus.driver || "Unassigned"}</dd></div>
        <div><dt>Trips today</dt><dd>{bus.trips}</dd></div>
        <div><dt>Last tracking signal</dt><dd>{bus.lastSignal ? <time dateTime={bus.lastSignal}>{signalTime(bus.lastSignal)} IST</time> : "No signal recorded"}</dd></div>
      </dl>
    </article>)}</div> : <p className={styles.empty}>No buses have been added for this school.</p>}
  </div>;
}
