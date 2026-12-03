export const calendarApi = "/api/transport/operations-calendar";

export async function calendarRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to load transport operations.");
  return data;
}
