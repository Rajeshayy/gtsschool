import { readDb, getPickupDropData, todayIST } from "@/lib/db";
import { TodayOverviewClient } from "@/components/TodayOverviewClient";
import { isAnalysisSample } from "@/lib/transport/analysis-sample";

export const dynamic = "force-dynamic";

export default async function Today() {
  const db = (await readDb());
  const operationalData = {
    ...db,
    routes: db.routes.filter(record => !isAnalysisSample(record)),
    vehicles: db.vehicles.filter(record => !isAnalysisSample(record)),
    students: db.students.filter(record => !isAnalysisSample(record)),
    trips: db.trips.filter(record => !isAnalysisSample(record)),
    leaves: db.leaves.filter(record => !isAnalysisSample(record)),
  };
  const today = todayIST();
  const pdRows = (await getPickupDropData(today, undefined, operationalData));

  const openAlerts = db.alerts.filter((a) => !a.acked_at && !isAnalysisSample(a));
  const studentCount = operationalData.students.filter((s) => s.active).length;
  const boardedCount = pdRows.filter((r) => !!r.board_at).length;
  const droppedCount = pdRows.filter((r) => !!r.drop_at).length;
  const absentCount = pdRows.filter((r) => r.status.includes("absent")).length;
  const safetyIssues = pdRows.filter((r) => r.status === "not_tapped_out").length + openAlerts.filter((a) => a.severity === 0).length;

  return (
    <TodayOverviewClient
      schoolName={db.school.name}
      today={today}
      routes={operationalData.routes}
      vehicles={operationalData.vehicles}
      trips={operationalData.trips}
      alerts={openAlerts}
      calendar={db.calendar.filter(record => !isAnalysisSample(record))}
      studentCount={studentCount}
      boardedCount={boardedCount}
      droppedCount={droppedCount}
      absentCount={absentCount}
      safetyIssues={safetyIssues}
    />
  );
}
