export const driverProfileGroups = {
  "Driver Information": [
    ["name", "Name"], ["vendor", "Vendor"], ["city", "City"], ["employeeId", "Driver Id"],
    ["driverAge", "Driver Age", "number"], ["dateOfBirth", "Date Of Birth", "date"],
    ["phone", "Phone Numbers"], ["profileImage", "Profile Image", "file"],
    ["inductionDate", "Induction Date", "date"], ["deactivationDate", "Deactivation Date", "date"],
  ],
  "License & Badge Details": [
    ["licenceNo", "Driver License Number"], ["licenceExpiry", "Driver license expiry date", "date"],
    ["badgeNo", "Badge Number"], ["badgeExpiry", "Badge Expiry Date", "date"],
    ["eyeTestExpiry", "Eye Test Expiry Date", "date"],
  ],
  "Verification & Compliance": [
    ["complianceStatus", "Overall Compliance Status"],
    ["backgroundStatus", "Background Status Check"], ["backgroundExpiry", "Bgv Expiry Date", "date"],
    ["policeVerificationStatus", "Police Verification Status"],
    ["policeExpiry", "Police Verification Expiry Date", "date"],
    ["medicalStatus", "Medical Verification Status"], ["medicalExpiry", "Medical Verification Expiry Date", "date"],
    ["trainingVerificationStatus", "Training Verification Status"],
    ["trainingVerificationExpiry", "Training Verification Expiry Date", "date"],
    ["approvalStatus", "Overall Approval Status"], ["trainingStatus", "Training Status"],
  ],
  "Personal & Address Details": [
    ["permanentAddress", "Address", "textarea"], ["address", "Current Address", "textarea"],
    ["governmentIdType", "Govt Id Type"], ["governmentIdNumber", "Govt Id Number"],
  ],
  "Documents & Comments": [
    ["louDocument", "LOU Document", "file"],
    ["documentsUploaded", "Documents Uploaded", "textarea"],
    ["comments", "Comments", "textarea"],
    ["profileImageUpdatedAt", "Profile Image Update Date", "readonly"],
  ],
  "Approval & Audit Details": [
    ["approvedBy", "Approved By"], ["approvedOn", "Approved Time", "datetime-local"],
    ["createdBy", "Created By", "readonly"], ["createdAt", "Created Time", "readonly"],
    ["updatedBy", "Updated By", "readonly"], ["updatedAt", "Updated Time", "readonly"],
  ],
} as const;

export const additionalDriverFields = [
  ["email", "Login Email"], ["alternatePhone", "Alternate Phone Number"], ["gender", "Gender"],
  ["experience", "Driving Experience"], ["licenseClass", "License Class"],
  ["licenseIssueDate", "License Issue Date", "date"], ["backgroundDate", "Background Verification Date", "date"],
  ["policeDate", "Police Verification Date", "date"], ["medicalDate", "Medical Verification Date", "date"],
  ["trainingDate", "Training Date", "date"],
] as const;

const profileKeys = [
  "alternatePhone", "dateOfBirth", "gender", "permanentAddress", "governmentIdType", "governmentIdNumber",
  "vendor", "city", "licenseClass", "licenseIssueDate", "backgroundStatus", "backgroundDate",
  "policeDate", "medicalStatus", "medicalDate", "trainingStatus", "trainingDate",
  "complianceStatus", "approvalStatus", "approvedBy", "approvedOn", "comments",
  "driverAge", "inductionDate", "deactivationDate", "backgroundExpiry", "policeVerificationStatus",
  "eyeTestExpiry", "trainingVerificationStatus", "trainingVerificationExpiry", "documentsUploaded",
] as const;

export type DriverProfile = Partial<Record<(typeof profileKeys)[number] |
  "createdBy" | "createdAt" | "updatedBy" | "updatedAt", string>>;

export function getDriverProfileChanges(input: unknown): DriverProfile {
  if (!input || typeof input !== "object") return {};
  const values = input as Record<string, unknown>;
  const changes: DriverProfile = {};
  for (const key of profileKeys) {
    const value = values[key];
    if (typeof value === "string") changes[key] = value.trim().slice(0, 4000);
  }
  return changes;
}

export function driverProfileSummary(profile?: DriverProfile) {
  return { vendor: profile?.vendor, city: profile?.city, complianceStatus: profile?.complianceStatus };
}

export function isPoliceVerificationComplete(value: string) {
  return ["done", "success", "verified", "completed"].includes(value.trim().toLowerCase());
}
