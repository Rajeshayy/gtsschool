import Link from "next/link";
import { getSupervisorWorkspace } from "@/lib/transport/supervisor";
import { SUPERVISOR_NAV } from "@/lib/transport/supervisor-navigation";
import { PageTitle, schoolDate } from "./WorkspaceView";
import styles from "./supervisor.module.css";

export default async function SupervisorOverview() {
  const { date, buses, routes, runningTrips, tripCount } = await getSupervisorWorkspace();
  const metrics = [
    { value: buses.length, label: "Fleet buses", detail: `${buses.filter(bus => bus.routes.length).length} allocated to routes` },
    { value: routes.filter(route => route.active).length, label: "Active routes", detail: `${routes.length} routes in the network` },
    { value: runningTrips, label: "Trips in progress", detail: `${tripCount} total trips today` },
  ];
  const [allocation, monitoring, operations] = SUPERVISOR_NAV.slice(1, 4);
  const shortcuts = [
    { ...allocation, description: "See which routes and drivers are assigned to each bus." },
    { ...monitoring, description: "Follow today's departures, arrivals, and trip status by route." },
    { ...operations, description: "Review service status, trip activity, and the latest tracker signal." },
  ];

  return <div className={styles.stack}>
    <div className={styles.hero}>
      <PageTitle title="Transport Supervisor dashboard" description="Oversee bus assignments, monitor routes, and review daily fleet operations.">
        <time dateTime={date}>{schoolDate(date)}</time>
      </PageTitle>
    </div>
    <div className={styles.metrics}>
      {metrics.map(metric => <article className={styles.metric} key={metric.label}>
        <h2>{metric.label}</h2><strong>{metric.value}</strong><p>{metric.detail}</p>
      </article>)}
    </div>
    <section className={styles.stack} aria-labelledby="workspaces-title">
      <h2 className={styles.sectionHeading} id="workspaces-title">Transport workspace</h2>
      <div className={styles.shortcutGrid}>
        {shortcuts.map(item => <Link href={item.href} className={styles.shortcut} key={item.href}>
          <span className={styles.shortcutIcon} aria-hidden="true">{item.icon}</span>
          <h3>{item.label}</h3><p>{item.description}</p><span className={styles.shortcutArrow} aria-hidden="true">↗</span>
        </Link>)}
      </div>
    </section>
  </div>;
}
