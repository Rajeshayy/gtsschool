export const PREMIA_SCHOOL_ID = "00000000-0000-0000-0000-00000000a001";

export const PT_ITEMS: { key: string; label: string; critical: boolean }[] = [
  { key: "brakes", label: "Brakes working", critical: true },
  { key: "tyres", label: "Tyres & wheel nuts", critical: true },
  { key: "doors", label: "Doors & emergency exit", critical: true },
  { key: "lights", label: "Lights & indicators", critical: false },
  { key: "horn", label: "Horn & wipers", critical: false },
  { key: "firstaid", label: "First-aid kit", critical: false },
  { key: "fire", label: "Fire extinguisher", critical: false },
  { key: "cctv", label: "CCTV working", critical: false },
  { key: "gps", label: "GPS device / panic button on", critical: false },
  { key: "governor", label: "Speed governor seal intact", critical: true },
  { key: "clean", label: "Bus clean, seats OK", critical: false },
  { key: "attendant", label: "Lady attendant on board", critical: true },
  { key: "fit", label: "Driver fit · no alcohol · in uniform", critical: true },
];

export const COMPLAINT_CATEGORIES: Record<string, string[]> = {
  Bus: ["AC / fans not working", "Bus delayed", "Cleanliness / seats", "Mechanical issue", "Other"],
  Driver: ["Over-speeding", "Rude behaviour", "Using phone while driving", "Missed stop", "Other"],
  Attendant: ["Attendant absent", "Not helping young children", "Rude behaviour", "Other"],
  Timing: ["Bus arrived late", "Bus left early", "Schedule confusion", "Other"],
  Other: ["General transport query", "Other"],
};

export function todayIST(): string {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
}

export function addDaysIST(baseDate: string, days: number): string {
  const dt = new Date(`${baseDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function daysUntil(dateStr?: string | null): number {
  if (!dateStr) return 999;
  const today = new Date(`${todayIST()}T00:00:00Z`).getTime();
  const target = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((target - today) / 86400000);
}
