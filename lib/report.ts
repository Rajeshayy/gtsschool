/** Shared shape of a v_pickup_drop row and helpers used by the page and the Excel export. */
export type PdRow = {
  trip_date: string; shift: "AM" | "PM"; trip_id: string; trip_status: string; started_at: string | null; ended_at: string | null;
  route_id: string; route_no: number; route_name: string; reg_no: string;
  student_id: string; student_name: string; class: string | null; section: string | null;
  stop_name: string | null; stop_seq: number | null; planned_time: string | null;
  board_at: string | null; board_source: string | null; drop_at: string | null; drop_source: string | null;
  absent: boolean | null; returned: boolean | null; otp_ok: boolean | null; leave_kind: string | null;
  ride_min: number | null; late_min: number | null; status: string;
};

export const STATUS_LABEL: Record<string, [string, "" | "ok" | "bad" | "warn"]> = {
  reached_school: ["Reached school", "ok"], dropped: ["Dropped", "ok"], on_bus: ["On bus", ""], waiting: ["Waiting", ""],
  scheduled: ["Scheduled", ""], absent: ["Absent", ""], informed_absent: ["Informed absent", ""],
  informed_parent_pickup: ["Parent picks up", ""], informed_parent_drop: ["Parent drops", ""],
  not_tapped_out: ["Not tapped out", "bad"], returned_to_school: ["Returned to school", "bad"], not_marked: ["Not marked", "warn"],
};

export const LATE_LIMIT = { AM: 5, PM: 10 } as const;
export const isException = (r: PdRow) =>
  ["not_tapped_out", "returned_to_school", "not_marked"].includes(r.status) || (r.late_min ?? 0) > LATE_LIMIT[r.shift];

export const time = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) : "";

export const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
