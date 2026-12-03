import { personDays } from "@/lib/attendance/model";
import { queryAttendance } from "@/lib/attendance/store";
import { resolveTripStatus } from "../db";
import { todayIST } from "../db/constants";
import type { DbSchema } from "../db/types";
import { assignmentFor, transportOperationsStudents, recordedStudentDay } from "./operations-history";

import { weekdays } from "./operations-dates";

export interface OperationsFilters { routeId?: string; vehicleId?: string }
const attendanceStatuses = ["Present", "Absent", "Late", "Leave"] as const;

export function buildOperationsCalendar(db: DbSchema, schoolId: string, filters: OperationsFilters = {}, today = todayIST()) {
  const students = transportOperationsStudents(db, schoolId);
  const routes = db.routes.filter(route => route.schoolId === schoolId);
  const vehicles = db.vehicles.filter(vehicle => vehicle.schoolId === schoolId);
  const drivers = db.drivers.filter(driver => driver.schoolId === schoolId);
  const routeIds = new Set(routes.map(route => route.id));
  const vehicleIds = new Set(vehicles.map(vehicle => vehicle.id));
  const driverIds = new Set(drivers.map(driver => driver.id));
  const history = db.operationsHistory;
  const trips = db.trips.filter(trip => routeIds.has(trip.routeId));

  function day(date: string) {
    const schoolEvents = db.calendar.filter(event => event.schoolId === schoolId && event.date === date);
    const dailyTrips = trips.filter(trip => trip.date === date);
    const daySubstitutes = db.substitutes.filter(sub => sub.date === date && routeIds.has(sub.routeId));
    const closed = schoolEvents.some(event => event.noTransport);
    const operatesOn = weekdays[(new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7];
    const schedules = date >= today && !closed ? (db.schedules ?? []).filter(schedule => schedule.active &&
      routeIds.has(schedule.routeId) && schedule.createdAt.slice(0, 10) <= date && schedule.daysOfOperation.includes(operatesOn)) : [];
    const assignments = [
      ...dailyTrips.map(trip => ({ ...assignmentFor(db, trip.routeId, trip.vehicleId, trip.driverId),
        id: trip.id, shift: trip.shift, source: "Trip" as const, status: resolveTripStatus(trip),
        departure: trip.startedAt ?? trip.scheduledStartTime ?? "", arrival: trip.actualArrivalTime ?? trip.endedAt ?? trip.expectedArrivalTime ?? "",
        notes: trip.notes ?? "", studentLogs: Object.values(trip.log ?? {}),
      })),
      ...schedules.filter(schedule => !dailyTrips.some(trip => trip.routeId === schedule.routeId && trip.shift === schedule.tripType))
        .map(schedule => ({ ...assignmentFor(db, schedule.routeId, schedule.vehicleId, schedule.driverId),
          id: schedule.id, shift: schedule.tripType, source: "Schedule" as const, status: "Scheduled",
          departure: schedule.departureTime, arrival: schedule.expectedArrival, notes: schedule.notes ?? "", studentLogs: [],
        })),
      ...daySubstitutes.map(sub => ({ ...assignmentFor(db, sub.routeId, sub.substituteVehicleId, sub.substituteDriverId),
        id: sub.id, shift: "", source: "Substitute" as const, status: "Assigned",
        departure: "", arrival: "", notes: sub.reason, studentLogs: [],
      })),
      ...routes.filter(route => !closed && !dailyTrips.some(trip => trip.routeId === route.id) &&
        !daySubstitutes.some(sub => sub.routeId === route.id) && !schedules.some(schedule => schedule.routeId === route.id))
        .flatMap(route => {
          const assignment = [...(history?.assignments[route.id] ?? [])].reverse().find(entry => entry.date <= date)?.assignment;
          return assignment?.vehicleId || assignment?.driverId ? [{
            ...assignment, id: route.id, shift: "", source: "Route assignment" as const, status: "Assigned",
            departure: "", arrival: "", notes: "", studentLogs: [],
          }] : [];
        }),
    ].filter(row => (!filters.routeId || row.routeId === filters.routeId) &&
      (!filters.vehicleId || row.vehicleId === filters.vehicleId));
    const eligibleRoutes = new Set(assignments.map(assignment => assignment.routeId));
    const matchesRoute = (routeId: string | null) => (!filters.routeId || filters.routeId === routeId) &&
      (!filters.vehicleId || (!!routeId && eligibleRoutes.has(routeId)));
    const tripEvidence = new Map<string, string[]>();
    for (const trip of dailyTrips) {
      if (resolveTripStatus(trip) === "Cancelled") continue;
      if (filters.vehicleId && trip.vehicleId !== filters.vehicleId) continue;
      for (const [id, log] of Object.entries(trip.log ?? {})) {
        if (log.status === "absent" && !log.boardAt && !log.dropAt) continue;
        const recorded = tripEvidence.get(id) ?? [];
        if (!recorded.includes(trip.routeId)) recorded.push(trip.routeId);
        tripEvidence.set(id, recorded);
      }
    }
    const rows = { Joined: [], Left: [], Active: [], "Not Using Transport": [] } as Record<
      "Joined" | "Left" | "Active" | "Not Using Transport",
      { id: string; name: string; studentCode: string; cls: string; routeId: string | null; routeName: string; pickup: string; drop: string; observed: boolean }[]
    >;
    let unknown = 0;
    for (const student of students) {
      const timeline = history?.students[student.id];
      const onDay = date <= today ? recordedStudentDay(timeline, date) : { recorded: false, state: null, events: [] };
      const row = (routeId: string | null, pickup = "", drop = "", observed = false) => ({
        id: student.id, name: student.name, studentCode: student.studentCode ?? student.id, cls: student.cls,
        routeId, routeName: routes.find(route => route.id === routeId)?.name ?? "Unassigned", pickup, drop, observed,
      });
      for (const event of onDay.events) {
        if (matchesRoute(event.state.routeId)) rows[event.kind].push(row(event.state.routeId, event.state.pickup, event.state.drop));
      }
      if (onDay.state && matchesRoute(onDay.state.routeId)) {
        rows[onDay.state.usingTransport ? "Active" : "Not Using Transport"].push(row(onDay.state.routeId, onDay.state.pickup, onDay.state.drop));
      } else if (!onDay.recorded) {
        const evidence = tripEvidence.get(student.id);
        const selected = evidence?.find(matchesRoute);
        if (selected) rows.Active.push(row(selected, "", "", true));
        else if (!evidence?.length && !filters.routeId && !filters.vehicleId) unknown++;
      }
    }
    const relevantStudents = new Set(filters.routeId || filters.vehicleId ? Object.values(rows).flat().map(student => student.id) : students.map(student => student.id));
    const relevantDrivers = filters.routeId || filters.vehicleId ? new Set(assignments.flatMap(item => item.driverId ? [item.driverId] : [])) : driverIds;
    const attendance = date > today ? [] : personDays(queryAttendance({ ...db, trips: dailyTrips }, { schoolId, role: "admin" },
      new URLSearchParams({ from: date, to: date, ...(filters.routeId ? { routeId: filters.routeId } : {}) })).rows);
    const attendanceSummary = (type: "student" | "driver") => Object.fromEntries(attendanceStatuses.map(status => [status,
      attendance.filter(row => row.person.kind === type && row.status === status &&
        (type === "student" ? relevantStudents : relevantDrivers).has(row.personId)).length])) as Record<typeof attendanceStatuses[number], number>;
    const assignedVehicles = new Set(assignments.flatMap(assignment => assignment.vehicleId ? [assignment.vehicleId] : []));
    const checks = db.checks.filter(check => check.date === date &&
      (filters.routeId || filters.vehicleId ? assignedVehicles : vehicleIds).has(check.vehicleId));
    const reports = db.reports.filter(report => report.schoolId === schoolId && report.date === date)
      .flatMap(report => report.rows.filter(row => matchesRoute(row.routeId)));
    return {
      date, rows, unknown, partialHistory: !history || date < history.since || date > today,
      assignments: assignments.map(({ studentLogs, ...row }) => ({ ...row,
        boarded: studentLogs.filter(log => log.boardAt || ["boarded", "atschool", "dropped"].includes(log.status)).length,
        absent: studentLogs.filter(log => log.status === "absent").length,
      })),
      attendance: { students: attendanceSummary("student"), drivers: attendanceSummary("driver") },
      checks: { recorded: checks.length, failed: checks.filter(check => Object.values(check.items).includes("fail")).length },
      events: schoolEvents, reports,
    };
  }

  const knownVehicles = new Map(vehicles.map(vehicle => [vehicle.id, { id: vehicle.id, name: vehicle.regNo }]));
  for (const trip of trips) {
    if (!knownVehicles.has(trip.vehicleId)) knownVehicles.set(trip.vehicleId, { id: trip.vehicleId, name: trip.vehicleId });
  }
  return {
    day, routes: routes.map(route => ({ id: route.id, name: route.name })), vehicles: [...knownVehicles.values()],
    students: students.map(student => ({ id: student.id, name: student.name, code: student.studentCode ?? student.id })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export type OperationsDay = ReturnType<ReturnType<typeof buildOperationsCalendar>["day"]>;
