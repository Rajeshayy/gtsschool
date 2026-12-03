import type { AttendanceTeacher, DailyAttendance } from "../attendance/model";
import type { DriverDocument } from "../driver-documents";
import type { PdRow } from "../report";
import type { OperationsHistory } from "../transport/operations-history";
import type { MonthlyTransportMail } from "../transport/monthly-transport-report";
import type { VehicleDocument, VehicleDocumentEvent, VehicleDocumentProfile } from "../transport/vehicle-documents";

export type Role = "admin" | "transport_admin" | "transport_supervisor" | "ops" | "driver" | "parent";

export function normalizeRole(value: unknown): Role | undefined {
  if (value === "external_transport") return "transport_supervisor";
  return isRole(value) ? value : undefined;
}

export interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  role: Role;
  schoolId: string;
  externalProfile?: import("../external-transport").ExternalTransportProfile;
  phone?: string | null;
  vehicleId?: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RoutingRequirements {
  arriveMinutesBefore: number;
  earliestPickup: string;
  maxRideMinutes: number;
  seatFillPercent: number;
  maxWalkMetres: number;
  stopGapMinutes: number;
  lastStopToSchoolMinutes: number;
  keepSiblingsSameStop: boolean;
  requireLadyAttendant: boolean;
  roadsToAvoid: string;
  notes: string;
}

export interface AlertThresholds {
  overspeedKmh: number;
  stopMinutes: number;
  offlineMinutes: number;
  latePickupMin: number;
  lateDropMin: number;
  expiryDays: number[];
}

export interface SchoolConfig {
  id: string;
  name: string;
  area: string;
  address: string;
  contactName: string;
  contactPhone: string;
  startTime: string;
  endTime: string;
  routingReq: RoutingRequirements;
  thresholds: AlertThresholds;
}

export type VehicleOperationalStatus = "Active" | "In Service" | "Maintenance" | "Inactive";

export interface VehicleRecord {
  id: string;
  schoolId: string;
  busNumber?: string;
  regNo: string;
  type: "Bus" | "Tempo Traveller" | "Van";
  ownership: "Owned" | "Hire";
  seatsPermitted: number;
  driverId: string | null;
  attendant: string;
  attendantPhone: string;
  gpsDeviceId: string;
  rfidReaderId: string;
  odo: number;
  serviceKm: number;
  lastServiceKm: number;
  lastServiceDate: string;
  nextServiceDate?: string;
  fcExpiry: string;
  permitExpiry: string;
  insuranceExpiry: string;
  pucExpiry: string;
  taxExpiry: string;
  extinguisherExpiry: string;
  firstAidExpiry: string;
  speedGovDue: string;
  gpsCertExpiry: string;
  cctvWorking: boolean;
  gpsOk: boolean;
  inWorkshop: boolean;
  status?: VehicleOperationalStatus;
  active?: boolean;
  routeId?: string | null;
}

export type DriverAvailabilityStatus = "Available" | "On Trip" | "Off Duty" | "Inactive";

export interface DriverRecord {
  driverType?: "standard" | "virtual";
  documents?: DriverDocument[];
  id: string;
  employeeId?: string;
  schoolId: string;
  name: string;
  email?: string;
  phone: string;
  address?: string;
  experience?: string;
  licenceNo: string;
  licenceExpiry: string;
  badgeNo: string;
  badgeExpiry: string;
  policeVerified: "Done" | "Pending";
  policeExpiry: string;
  medicalExpiry: string;
  vehicleId?: string | null;
  routeId?: string | null;
  userId?: string | null;
  availabilityStatus?: DriverAvailabilityStatus;
  active?: boolean;
}

export interface StopRecord {
  id: string;
  name: string;
  time: string;
  pmTime: string;
  coordinatesVerified?: boolean;
  lat: number;
  lng: number;
}

export interface RouteRecord {
  /** Positions on the schematic route; these do not represent GPS coordinates. */
  pickupPoints?: { id: string; name: string; position: number }[];
  id: string;
  schoolId: string;
  routeNo: number;
  routeCode?: string;
  name: string;
  startLocation?: string;
  endLocation?: string;
  geometry?: { lat: number; lng: number }[];
  estimatedDistanceKm?: number;
  estimatedDurationMin?: number;
  vehicleId: string | null;
  driverId?: string | null;
  additionalPassengers: number;
  stops: StopRecord[];
  active?: boolean;
}

export interface StudentRecord {
  id: string;
  studentCode?: string;
  schoolId: string;
  name: string;
  cls: string;
  section?: string;
  routeId: string | null;
  stop: string;
  pickupLocation?: string;
  dropStop?: string;
  address: string;
  parentName: string;
  parentPhone: string;
  email?: string;
  admissionDate?: string;
  gender?: string;
  parentUserId?: string | null;
  rfid: string;
  rfidStatus: "Active" | "Lost" | "Blocked";
  lat: number | null;
  lng: number | null;
  locSource?: string;
  consentRecorded: boolean;
  consentAt?: string;
  active: boolean;
}

export interface PreTripCheckRecord {
  id: string; // `${date}_${vehicleId}_${shift}`
  date: string;
  vehicleId: string;
  shift: "AM" | "PM";
  items: Record<string, "ok" | "fail">;
  note: string;
  by: string;
  at: string;
}

export interface TripStudentLog {
  status: "boarded" | "atschool" | "dropped" | "absent" | "returned";
  boardAt?: string;
  boardStop?: string;
  dropAt?: string;
  dropStop?: string;
  at?: string;
  otp?: string;
  otpOk?: boolean;
  rfid?: boolean;
  rfidOut?: boolean;
}

export type TripStatus =
  | "Scheduled"
  | "Boarding"
  | "Started"
  | "In Progress"
  | "Delayed"
  | "Completed"
  | "Cancelled";

export interface TripRecord {
  id: string; // `${date}_${routeId}_${shift}`
  date: string;
  routeId: string;
  shift: "AM" | "PM" | "Special";
  vehicleId: string;
  driverId: string | null;
  status?: TripStatus;
  scheduledStartTime?: string | null;
  expectedArrivalTime?: string | null;
  actualArrivalTime?: string | null;
  notes?: string;
  startedAt: string | null;
  endedAt: string | null;
  sos?: { at: string; by: string; resolvedAt?: string; resolvedBy?: string } | null;
  log: Record<string, TripStudentLog>;
}

export interface LeaveRecord {
  id: string;
  studentId: string;
  fromDate: string;
  toDate: string;
  trips: "AM" | "PM" | "both";
  kind: "absent" | "parent_pickup" | "parent_drop";
  reason: string;
  createdBy: string;
  createdAt: string;
  cancelled?: boolean;
}

export interface CalendarEventRecord {
  id: string;
  schoolId: string;
  date: string;
  type: "Holiday" | "Early dismissal" | "Late start" | "Exam" | "Event";
  title: string;
  time?: string;
  noTransport: boolean;
  notify: boolean;
}

export interface NoticeRecord {
  id: string;
  schoolId: string;
  date: string;
  at: string;
  audience: "all" | "route" | "bus";
  routeId?: string;
  vehicleId?: string;
  text: string;
  by: string;
  channel: "Push + WhatsApp" | "Push" | "WhatsApp";
}

export interface ComplaintNote {
  at: string;
  by: string;
  text: string;
}

export interface ComplaintRecord {
  id: string;
  schoolId: string;
  at: string;
  role: string;
  raisedByUserId?: string;
  raisedByName: string;
  raisedByPhone: string;
  about: "Bus" | "Driver" | "Attendant" | "Timing" | "Other";
  category: string;
  description: string;
  vehicleId: string | null;
  driverId: string | null;
  routeId: string | null;
  studentId: string | null;
  severity: "High" | "Normal";
  status: "Open" | "In progress" | "Resolved";
  assignee?: string;
  resolvedAt?: string;
  notes: ComplaintNote[];
}

export interface FuelLogRecord {
  id: string;
  vehicleId: string;
  date: string;
  litres: number;
  amount: number;
  odo: number;
  note: string;
  paidBy: string;
  by: string;
  reviewed?: boolean;
}

export interface MaintenanceJobRecord {
  id: string;
  vehicleId: string;
  type: string;
  desc: string;
  garage?: string;
  estimate?: number;
  cost?: number;
  odo?: number;
  status: "Reported" | "In workshop" | "Closed";
  openedOn: string;
  inOn?: string;
  closedOn?: string;
  by: string;
}

export interface RfidTapRecord {
  id: string;
  eventId: string;
  at: string;
  uid: string;
  vehicleId: string;
  routeId: string | null;
  studentId: string | null;
  studentName: string;
  shift: "AM" | "PM";
  dir: "in" | "out" | "unknown";
  flag: "unknown-card" | "lost-card" | "wrong-bus" | "duplicate" | null;
  lat: number | null;
  lng: number | null;
}

export interface TelemetryRecord {
  vehicleId: string;
  at: string;
  lat: number;
  lng: number;
  speed: number;
  ignition: boolean;
  gsm: number;
  battery: number;
  odo: number;
  panic: boolean;
  source: "device" | "phone";
}

export interface SubstituteRecord {
  id: string;
  date: string;
  routeId: string;
  originalVehicleId: string | null;
  substituteVehicleId: string | null;
  originalDriverId: string | null;
  substituteDriverId: string | null;
  attendant: string;
  reason: string;
  scope: "today" | "perm";
  createdAt: string;
}

export interface DailyReportRow {
  routeId: string;
  routeNo: number;
  routeName: string;
  driverName: string;
  attendant: string;
  isHired: boolean;
  kmReading: number;
  arrivalTime: string;
  totalStudents: number;
  presentStudents: number;
  absentStudents: number;
  totalAdditionalPassengers: number;
  presentAdditionalPassengers: number;
  remarks: string;
}

export interface DailyReportRecord {
  id: string; // `${date}_${schoolId}`
  date: string;
  schoolId: string;
  rows: DailyReportRow[];
  operatorRows: { role: string; name: string; status: string }[];
  savedAt: string;
  by: string;
}

export interface AlertIncidentNote {
  at: string;
  by: string;
  text: string;
}

export interface AlertRecord {
  id: string;
  kind: string;
  severity: number;
  message: string;
  vehicleId?: string;
  routeId?: string;
  status?: "Open" | "Acknowledged" | "Resolved";
  notes?: AlertIncidentNote[];
  created_at: string;
  acked_at: string | null;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
}

export interface TrackingPointRecord {
  id: string;
  vehicleId: string;
  driverId?: string | null;
  tripId?: string | null;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  timestamp: string;
  source: "gps_device" | "driver_app" | "manual";
}

export interface TransportScheduleRecord {
  id: string;
  routeId: string;
  vehicleId: string | null;
  driverId: string | null;
  tripType: "AM" | "PM" | "Special";
  departureTime: string;
  expectedArrival: string;
  daysOfOperation: string[];
  active: boolean;
  notes?: string;
  createdAt: string;
}

export interface TransportSettingsConfig {
  departmentName: string;
  contactName: string;
  contactPhone: string;
  operatingStart: string;
  operatingEnd: string;
  notifyDelays: boolean;
  notifyGpsOffline: boolean;
  notifyMaintenance: boolean;
  notifyRouteChanges: boolean;
  notifyEmergency: boolean;
  defaultPreTripRequired: boolean;
  defaultMaxSpeedKmh: number;
  gpsStaleMinutes: number;
}

export type TransportAttendanceStatus = DailyAttendance["status"];
export interface TransportAttendanceRecord {
  id: string;
  date: string;
  personType: "student" | "driver";
  personId: string;
  personName: string;
  departmentOrClass: string;
  status: TransportAttendanceStatus;
  remarks?: string;
  recordedBy: string;
  updatedAt: string;
}

export interface ActivityRecord {
  id: string;
  type:
    | "user_registered"
    | "user_updated"
    | "student_added"
    | "student_updated"
    | "driver_added"
    | "driver_updated"
    | "vehicle_added"
    | "vehicle_updated"
    | "route_created"
    | "route_updated"
    | "parent_added"
    | "trip_updated"
    | "schedule_updated"
    | "tracking_updated"
    | "alert_updated"
    | "settings_updated"
    | "system";
  title: string;
  description: string;
  actor: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  category:
    | "registration"
    | "driver"
    | "vehicle"
    | "alert"
    | "route"
    | "trip"
    | "delay"
    | "gps"
    | "maintenance"
    | "system";
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface DbSchema {
  driverProfiles?: Record<string, import("@/lib/driver-profile").DriverProfile>;
  repairComplaints: import("../transport/repair-complaints").RepairComplaintRecord[];
  vehicleRepairs: (import("../transport/vehicle-repairs").VehicleRepair & { schoolId: string })[];
  users: UserRecord[];
  school: SchoolConfig;
  vehicles: VehicleRecord[];
  vehicleDocuments?: VehicleDocument[];
  vehicleDocumentProfiles?: Record<string, VehicleDocumentProfile>;
  vehicleDocumentEvents?: VehicleDocumentEvent[];
  vehicleDocumentReminders?: Record<string, { sentAt: string; providerId: string }>;
  drivers: DriverRecord[];
  routes: RouteRecord[];
  students: StudentRecord[];
  operationsHistory?: OperationsHistory | null;
  monthlyTransportRecipients?: Record<string, string>;
  monthlyTransportMail?: MonthlyTransportMail[];
  checks: PreTripCheckRecord[];
  trips: TripRecord[];
  leaves: LeaveRecord[];
  calendar: CalendarEventRecord[];
  notices: NoticeRecord[];
  complaints: ComplaintRecord[];
  fuel: FuelLogRecord[];
  jobs: MaintenanceJobRecord[];
  taps: RfidTapRecord[];
  telemetry: TelemetryRecord[];
  substitutes: SubstituteRecord[];
  reports: DailyReportRecord[];
  alerts: AlertRecord[];
  pickupDrop: PdRow[];
  activities?: ActivityRecord[];
  notifications?: NotificationRecord[];
  trackingLogs?: TrackingPointRecord[];
  schedules?: TransportScheduleRecord[];
  transportSettings?: TransportSettingsConfig;
  attendance?: TransportAttendanceRecord[];
  teachers: AttendanceTeacher[];
  driverAttendance: DailyAttendance[];
  studentAttendance: DailyAttendance[];
  teacherAttendance: DailyAttendance[];
  staffAttendance?: unknown;
}

/** Runtime allowlist also rejects roles from retired accounts and old sessions. */
export function isRole(value: unknown): value is Role {
  return typeof value === "string" && ["admin", "transport_admin", "transport_supervisor", "ops", "driver", "parent"].includes(value);
}
