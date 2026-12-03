import { hashPassword } from "../auth/password";
import { PREMIA_SCHOOL_ID } from "./constants";
import type { DbSchema, UserRecord } from "./types";
import { createStudentRoutes } from "./student-routes";

const EMPTY_DATA: Omit<DbSchema, "users"> = {
  repairComplaints: [],
  teachers: [],
  driverAttendance: [],
  studentAttendance: [],
  teacherAttendance: [],
  vehicleRepairs: [],
  "school": {
    "id": "00000000-0000-0000-0000-00000000a001",
    "name": "The Premia Academy",
    "area": "Attapur",
    "address": "Pillar No. 102, Karwan Sahu Road, Attapur, Hyderabad 500008",
    "contactName": "",
    "contactPhone": "",
    "startTime": "08:00",
    "endTime": "15:15",
    "routingReq": {
      "arriveMinutesBefore": 10,
      "earliestPickup": "06:45",
      "maxRideMinutes": 60,
      "seatFillPercent": 100,
      "maxWalkMetres": 500,
      "stopGapMinutes": 8,
      "lastStopToSchoolMinutes": 12,
      "keepSiblingsSameStop": true,
      "requireLadyAttendant": true,
      "roadsToAvoid": "",
      "notes": ""
    },
    "thresholds": {
      "overspeedKmh": 40,
      "stopMinutes": 5,
      "offlineMinutes": 2,
      "latePickupMin": 5,
      "lateDropMin": 10,
      "expiryDays": [
        30,
        15,
        7
      ]
    }
  },
  "vehicles": [],
  vehicleDocuments: [],
  vehicleDocumentProfiles: {},
  vehicleDocumentEvents: [],
  vehicleDocumentReminders: {},
  "drivers": [],
  driverProfiles: {},
  "routes": createStudentRoutes(PREMIA_SCHOOL_ID, "The Premia Academy"),
  "students": [],
  operationsHistory: null,
  monthlyTransportRecipients: {},
  monthlyTransportMail: [],
  "checks": [],
  "trips": [],
  "leaves": [],
  "calendar": [],
  "notices": [],
  "complaints": [],
  "fuel": [],
  "jobs": [],
  "taps": [],
  "telemetry": [],
  "substitutes": [],
  "reports": [],
  "alerts": [],
  "pickupDrop": [],
  "activities": [],
  "notifications": [],
  "trackingLogs": [],
  "schedules": [],
  "transportSettings": {
    "departmentName": "The Premia Academy · Transport Department",
    "contactName": "",
    "contactPhone": "",
    "operatingStart": "06:30",
    "operatingEnd": "18:00",
    "notifyDelays": true,
    "notifyGpsOffline": true,
    "notifyMaintenance": true,
    "notifyRouteChanges": true,
    "notifyEmergency": true,
    "defaultPreTripRequired": true,
    "defaultMaxSpeedKmh": 40,
    "gpsStaleMinutes": 5
  },
  "attendance": []
};
const ADMIN_ACCOUNTS = [["admin","admin@premia.edu.in","AdminPassword123!","Premia Admin"],["transport_admin","transport@premia.edu.in","TransportPassword123!","Premia Transport Admin"]] as const;
export function createDefaultTransportData(existingUsers?: UserRecord[]): DbSchema {
 const now = new Date().toISOString();
 const users: UserRecord[] = existingUsers ?? ADMIN_ACCOUNTS.map(([role,email,password,fullName], index) => ({id: `initial-admin-${index}`,role,email,fullName,passwordHash:hashPassword(password),schoolId:PREMIA_SCHOOL_ID,active:true,phone:null,vehicleId:null,createdAt:now,updatedAt:now}));
 return {...structuredClone(EMPTY_DATA),users};
}
export function createDefaultTransportSettings(): NonNullable<DbSchema["transportSettings"]> { return structuredClone(EMPTY_DATA.transportSettings!); }
export function createDefaultSchedules(): NonNullable<DbSchema["schedules"]> { return structuredClone(EMPTY_DATA.schedules!); }
