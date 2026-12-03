import { randomUUID } from "node:crypto";
import { pushActivity } from "@/lib/db";
import { mutateStudentWorkspace, type StudentActor } from "@/lib/db/student-workspace";
import { nextStudentCode, validateStudentRows } from "./student-import";

export async function importStudentRows(actor: StudentActor, rawRows: unknown[]) {
  const { schoolId } = actor;

  return (await mutateStudentWorkspace(actor, "bulk", db => {
    const preview = validateStudentRows(db, schoolId, rawRows);
    const totals = { imported: 0, skipped: 0, duplicate: 0, failed: 0 };
    const reserved = preview.map(({ row }) => row.studentCode).filter(Boolean);
    const results = preview.map(({ row, duplicate, errors, transportUser }, index) => {
      const submitted = rawRows[index] as { selected?: boolean } | null;
      const status = duplicate ? "duplicate" : errors.length ? "failed" :
        submitted?.selected === false || (actor.role === "transport_admin" && !transportUser) ? "skipped" : "imported";
      totals[status]++;
      if (status === "imported") {
        db.students.push({
          id: `stu-${randomUUID()}`, schoolId, name: row.name, studentCode: row.studentCode || nextStudentCode(db.students, reserved),
          cls: row.cls, section: row.section, routeId: row.routeId || null, stop: row.stop,
          pickupLocation: row.stop || undefined, dropStop: row.drop || undefined, address: row.address,
          parentName: row.parentName, parentPhone: row.parentPhone,
          rfid: "", rfidStatus: "Blocked", lat: null, lng: null, consentRecorded: false, active: true,
        });
      }
      return { index: index + 1, code: row.studentCode, name: row.name, status,
        errors: errors.length ? errors : status === "skipped" ? [submitted?.selected === false ? "Not selected." : "Transport assignment required."] : [] };
    });
    if (totals.imported) pushActivity(db, { type: "student_added", title: "Student list imported",
      description: `${totals.imported} students imported`, actor: actor.fullName });
    return { count: totals.imported, totals, results };
  }));
}
