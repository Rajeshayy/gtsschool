export const DRIVER_DOCUMENT_TYPES = {
  licence: "Driving Licence",
  identity: "ID Proof",
  police: "Police Verification",
  medical: "Medical Certificate",
  profile: "Profile Image",
  lou: "LOU Document",
} as const;
export type DriverDocumentKind = keyof typeof DRIVER_DOCUMENT_TYPES;
export interface DriverDocument {
  id: string;
  kind: DriverDocumentKind;
  name: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}
export const DRIVER_DOCUMENT_LIMIT = 5 * 1024 * 1024;

export function detectDriverDocumentType(bytes: Uint8Array): string | null {
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
  if (bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((byte, index) => bytes[index] === byte)) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  return null;
}
