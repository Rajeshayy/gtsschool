import type { ReactNode } from "react";
import styles from "./supervisor.module.css";

const dateFormatter = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" });
const timeFormatter = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" });
const signalFormatter = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export function schoolDate(value: string) {
  return dateFormatter.format(new Date(`${value}T00:00:00+05:30`));
}

export function schoolTime(value: string) {
  return timeFormatter.format(new Date(value));
}

export function signalTime(value: string) {
  return signalFormatter.format(new Date(value));
}

export function PageTitle({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <header className={styles.pageTitle}>
    <div><h1>{title}</h1><p>{description}</p></div>
    {children}
  </header>;
}

export function Status({ value }: { value: string }) {
  const tone = ["Active", "In Service", "Completed"].includes(value) ? "green"
    : ["Maintenance", "Delayed", "Unassigned"].includes(value) ? "amber"
    : ["In Progress", "Started", "Boarding"].includes(value) ? "blue" : "neutral";
  return <span className={styles.status} data-tone={tone}>{value}</span>;
}
