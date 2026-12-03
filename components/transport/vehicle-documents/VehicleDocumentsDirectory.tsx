"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardCard } from "@/components/admin/DashboardCard";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";
import {
  complianceStatuses, documentKinds, documentTypes, expiryStatuses, filterVehicleDocumentRows,
  summarizeVehicleDocuments, vehicleColumns, VEHICLE_DOCUMENT_API, VEHICLE_DOCUMENT_PATH, VEHICLE_TYPES,
  type VehicleDocumentFilters, type VehicleDocumentRow,
} from "@/lib/transport/vehicle-documents";
import styles from "./vehicle-documents.module.css";

const cards = [
  { title: "Total Vehicles", value: "vehicles", filter: "", icon: "🚌", tone: "blue" },
  { title: "Total Documents Uploaded", value: "uploaded", filter: "Uploaded", icon: "📄", tone: "blue" },
  { title: "Valid Documents", value: "valid", filter: "Valid", icon: "✓", tone: "green" },
  { title: "Documents Expiring Soon", value: "expiring", filter: "Expiring Soon", icon: "◷", tone: "amber" },
  { title: "Expired Documents", value: "expired", filter: "Expired", icon: "!", tone: "red" },
  { title: "Pending Approvals", value: "pending", filter: "Pending", icon: "⋯", tone: "amber" },
] as const;

export function valueDisplay(value?: string | number | null) {
  return value === "" || value == null ? "—" : String(value);
}

export function statusBadge(status: string) {
  if (["Approved", "Compliant"].includes(status)) return "ok";
  if (["Rejected", "Non-compliant"].includes(status)) return "bad";
  if (["Pending", "Expiring Soon", "Incomplete"].includes(status)) return "warn";
  return "";
}

const columns: TableColumn<VehicleDocumentRow>[] = vehicleColumns.map(([key, label]) => ({
  key, label,
  render: (vehicle) => {
    const value = valueDisplay(vehicle[key]);
    if (key === "regNo") return <Link href={`${VEHICLE_DOCUMENT_PATH}/${encodeURIComponent(vehicle.id)}`}><strong>{value}</strong></Link>;
    if (key === "compliance" || key === "approval" || key === "driverCompliance") {
      return <span className={`chip ${statusBadge(value)}`}>{value}</span>;
    }
    return value;
  },
}));

function choices(vehicles: VehicleDocumentRow[], key: "offices" | "driverName" | "contractName") {
  return [...new Set(vehicles.flatMap(vehicle => vehicle[key] ? [vehicle[key]] : []))].sort((a, b) => a.localeCompare(b));
}

export function VehicleDocumentsDirectory({ initialFilters }: { initialFilters: VehicleDocumentFilters }) {
  const [vehicles, setVehicles] = useState<VehicleDocumentRow[]>([]);
  const [summary, setSummary] = useState<ReturnType<typeof summarizeVehicleDocuments> | null>(null);
  const [filters, setFilters] = useState(initialFilters);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [format, setFormat] = useState("xlsx");
  const [scope, setScope] = useState("filtered");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(VEHICLE_DOCUMENT_API, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Unable to load vehicle documents.");
        if (!controller.signal.aborted) { setVehicles(data.vehicles); setSummary(data.summary); setError(""); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Unable to load vehicle documents.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    const interval = window.setInterval(load, 5 * 60_000);
    return () => { controller.abort(); window.clearInterval(interval); };
  }, [refresh]);

  const filtered = filterVehicleDocumentRows(vehicles, filters);
  const setFilter = (key: keyof VehicleDocumentFilters, value: string) => setFilters(current => ({ ...current, [key]: value }));
  const params = new URLSearchParams(scope === "filtered" ? filters : {});
  params.set("format", format);
  params.set("scope", scope);
  const controls = [
    { key: "type", label: "Vehicle Type", options: VEHICLE_TYPES },
    { key: "compliance", label: "Overall Compliance Status", options: complianceStatuses },
    { key: "documentType", label: "Document Type", options: documentTypes },
    { key: "expiry", label: "Expiry Status", options: expiryStatuses },
    { key: "driverName", label: "Driver Name", options: choices(vehicles, "driverName") },
    { key: "offices", label: "Office", options: choices(vehicles, "offices") },
    { key: "contractName", label: "Contract Name", options: choices(vehicles, "contractName") },
  ] as const;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <header className="portal-highlight row between">
        <h1>Vehicle Documents Management</h1>
        <Link href={`${VEHICLE_DOCUMENT_PATH}/new`} className="btn pri">+ Add Vehicle</Link>
      </header>
      {error && <div role="alert" className={`panel ${styles.error}`}>{error} <button className="btn sm" onClick={() => setRefresh(value => value + 1)}>Retry</button></div>}
      <div className="admin-kpi-grid" aria-label="Vehicle document summary">
        {cards.map(card => (
          <button key={card.value} type="button" className={styles.summaryButton}
            aria-pressed={(filters.summary ?? "") === card.filter}
            onClick={() => card.filter ? setFilter("summary", filters.summary === card.filter ? "" : card.filter) : setFilters({})}>
            <DashboardCard title={card.title} count={summary?.[card.value] ?? "—"} icon={card.icon} tone={card.tone} />
          </button>
        ))}
      </div>

      <section className="panel">
        <div className={styles.filters} role="group" aria-label="Vehicle filters">
          <label>Registration Number
            <input type="search" value={filters.q ?? ""} onChange={event => setFilter("q", event.target.value)} placeholder="Search registration number" />
          </label>
          {controls.map(({ key, label, options }) => (
            <label key={key}>{label}
              <select aria-label={label} value={filters[key] ?? ""} onChange={event => setFilter(key, event.target.value)}>
                <option value="">All</option>
                {options.map(option => <option key={option} value={option}>{key === "documentType" ? documentKinds[option as keyof typeof documentKinds].label : option}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className={`row between ${styles.toolbar}`} style={{ marginTop: 14 }}>
          <div className={`row ${styles.toolbar}`}>
            <span role="status">{loading ? "Loading vehicles…" : `${filtered.length} of ${vehicles.length} vehicles`}</span>
            {filters.summary && <span className="chip">{cards.find(card => card.filter === filters.summary)?.title}</span>}
            <button className="btn sm" type="button" onClick={() => setFilters({})}>Clear filters</button>
          </div>
          <div className={`row ${styles.toolbar}`}>
            <select aria-label="Export scope" value={scope} onChange={event => setScope(event.target.value)}>
              <option value="filtered">Filtered Vehicles</option><option value="all">All Vehicles</option>
            </select>
            <select aria-label="Export format" value={format} onChange={event => setFormat(event.target.value)}>
              <option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (.csv)</option><option value="pdf">PDF (.pdf)</option>
            </select>
            <a className="btn sm" href={`${VEHICLE_DOCUMENT_API}/export?${params}`} download>Download / Export</a>
          </div>
        </div>
      </section>
      <div className={styles.table}>
        <DataTable columns={columns} rows={filtered} loading={loading} emptyText="No vehicles match these filters." rowKey={vehicle => vehicle.id} />
      </div>
    </div>
  );
}
