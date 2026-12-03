export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { readPortalDatabase } = await import("./lib/supabase/portal-database");
      try {
        await readPortalDatabase();
      } catch (error) {
        console.error("[Supabase] Connection failed | Project ID: tnhmhutsfnyczymmpqsj |", error instanceof Error ? error.message : "Unknown connection error");
      }
    }
    const [{ startVehicleDocumentReminders }, { startMonthlyTransportReports }] = await Promise.all([
      import("./lib/transport/vehicle-document-reminders"),
      import("./lib/transport/monthly-transport-report"),
    ]);
    startVehicleDocumentReminders();
    startMonthlyTransportReports();
  }
}
