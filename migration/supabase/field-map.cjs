"use strict";

// Source field: target column: validator. A trailing ! requires a non-null
// source value. ~ puts a validated value in details. - handles it separately
// or retains it only in the immutable source archive. Nested shapes are explicit.
const specification = {
  school: "id:id:id! name:name:text! startTime:start_time:clock endTime:end_time:clock ~area:t ~address:t ~contactName:t ~contactPhone:t ~routingReq:routing ~thresholds:thresholds",
  transportSettings: "operatingStart:operating_start:clock operatingEnd:operating_end:clock ~departmentName:t ~contactName:t ~contactPhone:t ~notifyDelays:b ~notifyArrivals:b ~notifyBreakdowns:b ~notifyOverSpeed:b ~notifyGpsOffline:b ~notifyMaintenance:b ~notifyRouteChanges:b ~notifyEmergency:b ~defaultPreTripRequired:b ~defaultMaxSpeedKmh:n ~gpsStaleMinutes:n",
  users: "id:id:id! schoolId:school_id:id! email:email:email! fullName:full_name:text! role:role:role! active:active:b! vehicleId:vehicle_id:id createdAt:created_at:z updatedAt:updated_at:z ~phone:t -externalProfile:object -passwordHash:scrypt!",
  "users.credentials": "passwordHash:scrypt_hash:scrypt!",
  "users.externalProfile": "~qualification:t ~address:t ~dateOfBirth:d ~gender:t ~company:t ~designation:t ~experience:t ~emergencyName:t ~emergencyPhone:t ~idType:t ~idNumber:t -documents:array",
  vehicles: "id:id:id! schoolId:school_id:id! regNo:registration:text! busNumber:bus_number:t status:status:vehicleStatus active:active:b ~type:vehicleType ~ownership:ownership ~seatsPermitted:int ~attendant:t ~attendantPhone:t ~gpsDeviceId:t ~rfidReaderId:t ~odo:n ~serviceKm:n ~lastServiceKm:n ~lastServiceDate:d ~nextServiceDate:d ~fcExpiry:d ~permitExpiry:d ~insuranceExpiry:d ~pucExpiry:d ~taxExpiry:d ~extinguisherExpiry:d ~firstAidExpiry:d ~speedGovDue:d ~gpsCertExpiry:d ~cctvWorking:b ~gpsOk:b ~inWorkshop:b -routeId:id -driverId:id",
  drivers: "id:id:id! schoolId:school_id:id! name:name:text! employeeId:employee_id:t active:active:b userId:user_id:id ~driverType:t ~email:email ~phone:t ~address:t ~experience:t ~licenceNo:t ~licenceExpiry:d ~badgeNo:t ~badgeExpiry:d ~policeVerified:t ~policeExpiry:d ~medicalExpiry:d ~availabilityStatus:driverStatus -routeId:id -vehicleId:id -documents:array",
  routes: "id:id:id! schoolId:school_id:id! routeNo:route_no:positive! name:name:text! routeCode:route_code:t active:active:b geometry:geometry:geometry ~startLocation:t ~endLocation:t ~estimatedDistanceKm:n ~estimatedDurationMin:n ~additionalPassengers:int -vehicleId:id -driverId:id -stops:array -pickupPoints:array",
  "routes.stops": "id:id:id! name:name:text! time:pickup_time:clock pmTime:drop_time:clock lat:latitude:lat lng:longitude:lng coordinatesVerified:coordinates_verified:b",
  "routes.pickupPoints": "id:id:id! name:name:text! position:schematic_position:position!",
  students: "id:id:id! schoolId:school_id:id! name:name:text! studentCode:admission_number:t cls:class_name:t section:section:t active:active:b! routeId:route_id:id parentUserId:parent_user_id:id ~stop:t ~pickupLocation:t ~dropStop:t ~address:t ~parentName:t ~parentPhone:t ~email:email ~admissionDate:d ~gender:t ~rfid:t ~rfidStatus:rfidStatus ~lat:lat ~lng:lng ~locSource:t ~consentRecorded:b ~consentAt:z -requestedPickupLocation:opaque -requestedRoute:opaque",
  teachers: "id:id:id! schoolId:school_id:id! name:name:text fullName:name:text employeeId:employee_id:t teacherCode:employee_id:t active:active:b routeId:route_id:id ~pickup:t ~drop:t ~department:t ~designation:t ~documentedAt:z ~notes:t",
  schedules: "id:id:id! routeId:route_id:id! vehicleId:vehicle_id:id driverId:driver_id:id tripType:shift:shift! departureTime:departure_time:clock expectedArrival:arrival_time:clock active:active:b! createdAt:created_at:z ~daysOfOperation:weekdays ~notes:t",
  trips: "id:id:id! date:service_date:d! shift:shift:shift! routeId:route_id:id! vehicleId:vehicle_id:id! driverId:driver_id:id status:status:tripStatus scheduledStartTime:departure_time:clock expectedArrivalTime:expected_arrival_time:clock actualArrivalTime:actual_arrival_time:clock startedAt:started_at:z endedAt:ended_at:z ~notes:t ~sos:sos -log:object",
  "trips.log": "status:status:passengerStatus! boardAt:boarded_at:eventClock dropAt:dropped_at:eventClock at:recorded_at:eventClock ~boardStop:t ~dropStop:t ~otpOk:b ~rfid:b ~rfidOut:b -otp:t",
  checks: "id:id:id! date:service_date:d! vehicleId:vehicle_id:id! shift:shift:amPm! at:checked_at:z ~items:checkItems ~note:t ~by:t",
  leaves: "id:id:id! studentId:student_id:id! fromDate:from_date:d! toDate:to_date:d! cancelled:cancelled:b ~trips:leaveShift ~kind:leaveKind ~reason:t ~createdBy:t ~createdAt:z",
  calendar: "id:id:id! schoolId:school_id:id! date:service_date:d! title:title:text! type:event_type:t noTransport:no_transport:b ~time:clock ~notify:b",
  notices: "id:id:id! schoolId:school_id:id! date:service_date:d! at:published_at:z routeId:route_id:id vehicleId:vehicle_id:id ~audience:t ~text:t ~by:t ~channel:t",
  complaints: "id:id:id! schoolId:school_id:id! raisedByUserId:raised_by_user_id:id studentId:student_id:id routeId:route_id:id vehicleId:vehicle_id:id driverId:driver_id:id status:status:t at:occurred_at:z ~role:t ~raisedByName:t ~raisedByPhone:t ~about:t ~category:t ~description:t ~severity:t ~assignee:t ~resolvedAt:z -notes:array",
  "complaints.notes": "at:occurred_at:z ~by:t ~text:t",
  fuel: "id:id:id! date:service_date:d! vehicleId:vehicle_id:id! litres:litres:n amount:amount:n ~odo:n ~note:t ~paidBy:t ~by:t ~reviewed:b",
  jobs: "id:id:id! vehicleId:vehicle_id:id! openedOn:opened_on:d closedOn:closed_on:d status:status:t ~type:t ~desc:t ~garage:t ~estimate:n ~cost:n ~odo:n ~inOn:d ~by:t",
  taps: "id:id:id! eventId:event_id:id! at:occurred_at:z routeId:route_id:id vehicleId:vehicle_id:id! studentId:student_id:id ~uid:t ~studentName:t ~shift:amPm ~dir:t ~flag:t ~lat:lat ~lng:lng",
  telemetry: "vehicleId:vehicle_id:id! at:occurred_at:z! lat:latitude:lat lng:longitude:lng ~speed:n ~ignition:b ~gsm:n ~battery:n ~odo:n ~panic:b ~source:t",
  substitutes: "id:id:id! date:service_date:d! routeId:route_id:id! originalVehicleId:original_vehicle_id:id substituteVehicleId:substitute_vehicle_id:id originalDriverId:original_driver_id:id substituteDriverId:substitute_driver_id:id ~attendant:t ~reason:t ~scope:t ~createdAt:z",
  trackingLogs: "id:id:id! vehicleId:vehicle_id:id! driverId:driver_id:id tripId:trip_id:id timestamp:occurred_at:z! lat:latitude:lat! lng:longitude:lng! source:source:gpsSource! ~speed:n ~heading:n",
  reports: "id:id:id! schoolId:school_id:id! date:service_date:d! savedAt:saved_at:z ~by:t -rows:array -operatorRows:array",
  "reports.rows": "routeId:route_id:id ~routeNo:int ~routeName:t ~driverName:t ~attendant:t ~isHired:b ~kmReading:n ~arrivalTime:clock ~totalStudents:int ~presentStudents:int ~absentStudents:int ~totalAdditionalPassengers:int ~presentAdditionalPassengers:int ~remarks:t",
  "reports.operatorRows": "~role:t ~name:t ~status:t",
  alerts: "id:id:id! vehicleId:vehicle_id:id routeId:route_id:id created_at:occurred_at:z status:status:t ~kind:t ~severity:n ~message:t ~acked_at:z ~resolvedAt:z ~resolvedBy:t -notes:array",
  "alerts.notes": "at:occurred_at:z ~by:t ~text:t",
  pickupDrop: "trip_date:service_date:d! shift:shift:amPm! trip_id:trip_id:id route_id:route_id:id student_id:student_id:id ~trip_status:t ~started_at:z ~ended_at:z ~route_no:int ~route_name:t ~reg_no:t ~student_name:t ~class:t ~section:t ~stop_name:t ~stop_seq:int ~planned_time:clock ~board_at:z ~board_source:t ~drop_at:z ~drop_source:t ~absent:b ~returned:b ~otp_ok:b ~leave_kind:t ~ride_min:n ~late_min:n ~status:t",
  activities: "id:id:id! createdAt:created_at:z type:activity_type:t ~title:t ~description:t ~actor:t",
  notifications: "id:id:id! createdAt:created_at:z category:category:t read:is_read:b! ~title:t ~message:t",
  attendance: "id:id:id! date:service_date:d! personType:person_type:personType! personId:source_person_id:id! status:status:attendanceStatus! updatedAt:updated_at:z ~personName:t ~departmentOrClass:t ~remarks:t ~recordedBy:t",
  driverAttendance: "id:id:id! date:service_date:d! personId:person_id:id! status:status:attendanceStatus! checkIn:check_in:clock checkOut:check_out:clock createdAt:created_at:z updatedAt:updated_at:z transportRouteId:route_id:id ~transportBus:t ~remarks:t ~recordedBy:t",
  teacherAttendance: "@driverAttendance",
  studentAttendance: "id:id:id! date:service_date:d! personId:source_person_id:id! status:status:attendanceStatus! updatedAt:updated_at:z ~remarks:t ~checkIn:clock ~checkOut:clock ~createdAt:z ~transportRouteId:id ~transportBus:t",
  "operationsHistory.students.states": "date:service_date:d! -state:state",
  "operationsHistory.students.events": "date:service_date:d! ~kind:transportEvent -state:state",
  "operationsHistory.students.periods": "start:from_date:d! end:to_date:d routeId:route_id:id",
  "operationsHistory.assignments": "date:service_date:d! routeId:route_id:id! vehicleId:vehicle_id:id driverId:driver_id:id ~routeName:t ~vehicleRegNo:t ~vehicleType:t ~ownership:t ~seats:int ~driverName:t",
  "operationsHistory.since": ":transport_history_since:d!",
  vehicleDocuments: "id:id:id! schoolId:school_id:id vehicleId:vehicle_id:id! kind:document_kind:t expiryDate:expiry_date:d uploadedAt:uploaded_at:z ~documentNumber:t ~issueDate:d ~status:t ~reviewStatus:t ~createdAt:z ~updatedAt:z ~notes:t ~decision:vehicleDecision ~decisionNote:t ~reviewedBy:t ~reviewedAt:z ~seriesId:id ~uploadedBy:t ~replacedAt:z -name:t -mimeType:mime -size:positive",
  vehicleDocumentProfiles: "~offices:t ~manufacturingDate:d ~registrationDate:d ~inductionDate:d ~ehs:t ~comments:t ~fuelType:t ~permitType:t ~contractName:t ~challan:t ~insuranceProvider:t ~insurancePolicyNumber:t ~pucCenter:t ~fitnessCertificateNumber:t ~permitNumber:t ~taxReceiptNumber:t ~createdBy:t ~createdAt:z ~approvedBy:t ~approvedAt:z ~updatedBy:t ~updatedAt:z",
  vehicleDocumentEvents: "id:id:id! schoolId:school_id:id vehicleId:vehicle_id:id! documentId:document_id:id at:occurred_at:z ~action:t ~description:t ~kind:t ~event:t ~type:t ~field:t ~message:t ~actor:t ~by:t ~from:t ~to:t ~decision:t ~note:t",
  vehicleDocumentReminders: "sentAt:sent_at:z! providerId:provider_id:id!",
  driverProfiles: "~alternatePhone:t ~dateOfBirth:d ~gender:t ~permanentAddress:t ~governmentIdType:t ~governmentIdNumber:t ~vendor:t ~city:t ~licenseClass:t ~licenseIssueDate:d ~backgroundStatus:t ~backgroundDate:d ~policeDate:d ~medicalStatus:t ~medicalDate:d ~trainingStatus:t ~trainingDate:d ~complianceStatus:t ~approvalStatus:t ~approvedBy:t ~approvedOn:localOrInstant ~comments:t ~driverAge:t ~inductionDate:d ~deactivationDate:d ~backgroundExpiry:d ~policeVerificationStatus:t ~eyeTestExpiry:d ~trainingVerificationStatus:t ~trainingVerificationExpiry:d ~documentsUploaded:t ~createdBy:t ~createdAt:z ~updatedBy:t ~updatedAt:z",
  monthlyTransportRecipients: ":recipient:email!",
  monthlyTransportMail: "id:id:id! schoolId:school_id:id! month:report_month:month! recipient:recipient:email! status:status:t attempts:attempts:int attemptedAt:attempted_at:z ~trigger:t ~actor:t ~providerId:t ~error:t ~snapshot:reportSnapshot",
  repairComplaints: "id:id:id! schoolId:school_id:id! driverUserId:driver_user_id:id! status:status:t createdAt:created_at:z ~driverName:t ~vehicle:t ~description:t -updates:array",
  "repairComplaints.updates": "~status:t ~note:t ~updatedAt:z ~updatedBy:t",
  vehicleRepairs: "id:id:id! schoolId:school_id:id! createdAt:created_at:z ~driverName:t ~vehicle:t ~busName:t ~busNumber:t ~parts:textArray ~notes:t ~batteryNumber:t ~createdBy:t -bills:array",
  "users.externalProfile.documents": "id:id:id! kind:document_kind:text! name:display_name:text! mimeType:mime_type:mime! size:byte_size:positive! uploadedAt:uploaded_at:z",
  "drivers.documents": "@users.externalProfile.documents",
  "vehicleRepairs.bills": "id:id:id! name:display_name:text! mimeType:mime_type:mime!",
};

const enums = {
  role: ["admin","transport_admin","transport_supervisor","ops","driver","parent"],
  shift: ["AM","PM","Special"], amPm: ["AM","PM"],
  attendanceStatus: ["Present","Absent","Late","Half Day","Leave"],
  vehicleStatus: ["Active","In Service","Maintenance","Inactive"],
  driverStatus: ["Available","On Trip","Off Duty","Inactive"],
  vehicleType: ["Bus","Tempo Traveller","Van"], ownership: ["Owned","Hire"],
  tripStatus: ["Scheduled","Boarding","Started","In Progress","Delayed","Completed","Cancelled"],
  passengerStatus: ["boarded","atschool","dropped","absent","returned"],
  leaveShift: ["AM","PM","both"], leaveKind: ["absent","parent_pickup","parent_drop"],
  rfidStatus: ["Active","Lost","Blocked"], gpsSource: ["gps_device","driver_app","manual"],
  personType: ["student","driver","teacher"], transportEvent: ["Joined","Left"],
  mime: ["image/png","image/jpeg","image/webp","application/pdf"],
};

function isDate(value) {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0,10) === value;
}
const clock = value => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/.test(value);
const instant = value => typeof value === "string" && isDate(value.slice(0,10)) &&
  /T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value.slice(10)) &&
  Number.isFinite(Date.parse(value));
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const range = (value,min,max) => Number.isFinite(value) && value >= min && value <= max;
function shape(value, fields) {
  if (!object(value)) return false;
  return Object.entries(value).every(([key,item]) => Object.hasOwn(fields,key) && valid(item,fields[key]));
}
function valid(value, type) {
  if (enums[type]) return enums[type].includes(value);
  switch (type) {
    case "id": case "text": return typeof value === "string" && Boolean(value.trim()) && value === value.trim() && !value.includes("\0");
    case "t": return typeof value === "string" && !value.includes("\0");
    case "b": return typeof value === "boolean";
    case "n": return Number.isFinite(value);
    case "int": return Number.isInteger(value) && range(value,0,2147483647);
    case "positive": return Number.isInteger(value) && range(value,1,2147483647);
    case "d": return isDate(value);
    case "clock": return clock(value);
    case "z": return instant(value);
    case "eventClock": return clock(value) || instant(value);
    case "month": return typeof value === "string" && isDate(value + "-01");
    case "email": return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    case "scrypt": return typeof value === "string" && /^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(value);
    case "lat": return range(value,-90,90);
    case "lng": return range(value,-180,180);
    case "position": return range(value,0,1);
    case "array": return Array.isArray(value);
    case "object": return object(value);
    case "opaque": return true; // Archive-only. Never projected.
    case "geometry": return Array.isArray(value) && value.length >= 2 && value.every(point =>
      shape(point,{ lat:"lat",lng:"lng" }) && valid(point.lat,"lat") && valid(point.lng,"lng"));
    case "state": return shape(value,{routeId:"id",usingTransport:"b",pickup:"t",drop:"t"}) ||
      object(value) && value.routeId === null && shape({...value,routeId:"absent"},{routeId:"id",usingTransport:"b",pickup:"t",drop:"t"});
    case "routing": return shape(value,{arriveMinutesBefore:"int",earliestPickup:"clock",maxRideMinutes:"int",seatFillPercent:"position100",
      maxWalkMetres:"int",stopGapMinutes:"int",lastStopToSchoolMinutes:"int",keepSiblingsSameStop:"b",requireLadyAttendant:"b",roadsToAvoid:"t",notes:"t"});
    case "thresholds": return shape(value,{overspeedKmh:"n",stopMinutes:"n",offlineMinutes:"n",latePickupMin:"n",lateDropMin:"n",expiryDays:"intArray"});
    case "position100": return range(value,0,100);
    case "intArray": return Array.isArray(value) && value.every(item => valid(item,"int"));
    case "textArray": return Array.isArray(value) && value.every(item => valid(item,"t"));
    case "weekdays": return Array.isArray(value) && new Set(value).size === value.length && value.every(item => ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].includes(item));
    case "checkItems": return object(value) && Object.values(value).every(item => item === "ok" || item === "fail");
    case "localOrInstant": return instant(value) || typeof value === "string" && isDate(value.slice(0,10)) && value[10] === "T" && clock(value.slice(11));
    case "vehicleDecision": return shape(value,{ status:"t",by:"t",at:"z",comment:"t" });
    case "sos": return shape(value,{at:"z",by:"t",resolvedAt:"z",resolvedBy:"t"});
    case "reportSnapshot": return shape(value,{from:"d",sheets:"reportSheets"});
    case "reportSheets": return Array.isArray(value) && value.every(sheet => shape(sheet,{name:"t",rows:"reportCells"}));
    case "reportCells": return Array.isArray(value) && value.every(row => Array.isArray(row) && row.every(cell => valid(cell,"t") || valid(cell,"n")));
    default: throw Error("Unknown mapping validator.");
  }
}

function fieldsFor(collection) {
  const rule = specification[collection];
  if (rule === undefined) return null;
  if (rule.startsWith("@")) return fieldsFor(rule.slice(1));
  return rule.split(/\s+/).filter(Boolean).map(token => {
    const [name, target, type] = token.split(":");
    const field = name.replace(/^[-~]/,"");
    const mode = name.startsWith("-") ? "source-only" : name.startsWith("~") ? "details" : "column";
    const validator = mode === "column" ? type : target;
    return { field, target: mode === "column" ? target : field, mode,
      type: validator.replace(/!$/,""), required: validator.endsWith("!") };
  });
}

function projectFields(collection, source, context = {}) {
  const map = fieldsFor(collection);
  if (!map) return { values: {}, issues: ["UNDECLARED_FIELD_MAPPING"] };
  const input = object(source) ? source : { "": source };
  const values = {}, details = {}, issues = [];
  if (Object.keys(input).some(key => !map.some(field => field.field === key))) issues.push("UNMAPPED_SOURCE_FIELDS");
  for (const rule of map) {
    const value = input[rule.field];
    if (value == null || value === "" && rule.type !== "t") {
      if (rule.required) issues.push("MISSING_FIELD:" + rule.field);
      continue;
    }
    if (!valid(value,rule.type)) { issues.push("INVALID_FIELD:" + rule.field); continue; }
    if (rule.mode === "source-only") continue;
    const table = rule.mode === "details" ? details : values;
    if (Object.hasOwn(table,rule.target) && table[rule.target] !== value) issues.push("CONFLICTING_FIELD:" + rule.field);
    let normalized = value;
    if (rule.type === "month") normalized = value + "-01";
    if (rule.type === "eventClock" && clock(value)) {
      if (!isDate(context.serviceDate)) { issues.push("MISSING_SERVICE_DATE:" + rule.field); continue; }
      normalized = context.serviceDate + "T" + (value.length === 5 ? value + ":00" : value) + "+05:30";
    }
    table[rule.target] = normalized;
  }
  if (["drivers","routes","vehicles"].includes(collection) && values.active === undefined) values.active = true;
  if (collection === "routes.stops" && values.coordinates_verified === undefined) values.coordinates_verified = false;
  if (collection.startsWith("operationsHistory.students.") && object(input.state)) {
    if (input.state.routeId) values.route_id = input.state.routeId;
    for (const field of ["usingTransport","pickup","drop"]) if (Object.hasOwn(input.state,field)) details[field] = input.state[field];
  }
  if (collection === "operationsHistory.since" && values.transport_history_since !== undefined) {
    details.transport_history_since = values.transport_history_since;
    delete values.transport_history_since;
  }
  if (Object.keys(details).length) values.details = details;
  return { values, issues };
}
module.exports = { specification, fieldsFor, projectFields };
