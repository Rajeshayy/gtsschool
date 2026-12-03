import { OperationsCalendar } from "@/components/transport/operations-calendar/OperationsCalendar";
import { todayIST } from "@/lib/db/constants";

export const dynamic = "force-dynamic";

export default function Page() {
  return <OperationsCalendar initialDate={todayIST()} />;
}
