import { getSupervisorWorkspace } from "@/lib/transport/supervisor";
import { PageTitle, Status } from "../WorkspaceView";
import { RefreshWorkspace } from "../RefreshWorkspace";
import styles from "../supervisor.module.css";

export default async function BusAllocationPage() {
  const { buses } = await getSupervisorWorkspace();
  const allocated = buses.filter(bus => bus.routes.length > 0).length;
  return <div className={styles.stack}>
    <PageTitle title="Bus Allocation" description="Review the buses, drivers, and routes assigned to your school."><RefreshWorkspace /></PageTitle>
    <section className={styles.panel} aria-labelledby="allocations-title">
      <div className={styles.panelHeading}><h2 id="allocations-title">Fleet assignments</h2><span>{allocated} allocated · {buses.length - allocated} unassigned</span></div>
      {buses.length ? <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Fleet assignments">
        <table className={styles.table}>
          <thead><tr><th scope="col">Bus</th><th scope="col">Assigned driver</th><th scope="col">Routes</th><th scope="col">Seats</th><th scope="col">Status</th></tr></thead>
          <tbody>{buses.map(bus => <tr key={bus.id}>
            <th scope="row">{bus.label}{bus.registration !== bus.label && <small>{bus.registration}</small>}</th>
            <td>{bus.driver || "Unassigned"}</td><td>{bus.routes.join(", ") || "Unassigned"}</td><td>{bus.seats}</td><td><Status value={bus.status} /></td>
          </tr>)}</tbody>
        </table>
      </div> : <p className={styles.empty}>No buses have been added for this school.</p>}
    </section>
  </div>;
}
