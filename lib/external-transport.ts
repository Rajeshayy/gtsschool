export const EXTERNAL_DOCUMENT_TYPES = {
  identity: "ID proof",
  qualification: "Qualification certificate",
  address: "Address proof",
  verification: "Police verification / other supporting document",
} as const;
export type ExternalDocumentKind = keyof typeof EXTERNAL_DOCUMENT_TYPES;
export const EXTERNAL_DOCUMENT_FIELD_PREFIX = "document_";
export interface ExternalDocument {
  id: string; kind: ExternalDocumentKind; name: string; mimeType: string; size: number; uploadedAt: string;
}
export interface ExternalTransportProfile {
  qualification: string; address: string; dateOfBirth: string; gender: string;
  company: string; designation: string; experience: string;
  emergencyName: string; emergencyPhone: string; idType: string; idNumber: string;
  documents: ExternalDocument[];
}
export const EXTERNAL_ID_TYPES = ["Aadhaar", "Driving licence", "Passport", "Voter ID", "Other government ID"] as const;
export const EXTERNAL_DOCUMENT_LIMIT = 5 * 1024 * 1024;
