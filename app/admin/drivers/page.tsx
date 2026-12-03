"use client";
import { AttendancePersonButton } from "@/components/transport/AttendanceDetailsModal";
import { uploadDriverDocuments, type DriverDocumentFiles } from "@/components/admin/DriverDocumentsFields";
import { DriverStatusBadge, type ProfileValues } from "@/components/transport/DriverProfile";
import type { DriverDocument } from "@/lib/driver-documents";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";
import { DriverFields } from "./DriverFields";
import styles from "./driver-management.module.css";

type DriverType = "standard" | "virtual";

interface DriverItem {
  id: string;
  name: string;
  email?: string;
  phone: string;
  licenceNo: string;
  licenceExpiry: string;
  active: boolean;
  driverType?: DriverType;
  employeeId?: string;
  city?: string;
  complianceStatus?: string;
  address?: string;
  documents?: DriverDocument[];
  assignedVehicleId: string | null;
  assignedVehicleRegNo: string | null;
  assignedRouteId: string | null;
  assignedRouteName: string | null;
}

interface RefOption {
  id: string;
  label: string;
}

export default function AdminDriversPage() {
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [vehicles, setVehicles] = useState<RefOption[]>([]);
  const [routes, setRoutes] = useState<RefOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [listType, setListType] = useState<DriverType>("standard");
  const [statusFilter, setStatusFilter] = useState("");
  const [complianceFilter, setComplianceFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<"add" | "view" | "edit" | null>(null);
  const [driverType, setDriverType] = useState<DriverType>("standard");
  const [editing, setEditing] = useState<DriverItem | null>(null);
  const [profile, setProfile] = useState<ProfileValues>({});
  const [opening, setOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [documentFiles, setDocumentFiles] = useState<DriverDocumentFiles>({});

  const [form, setForm] = useState({
    email: "",
    vehicleId: "",
    routeId: "",
    active: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [drvRes, vehRes, rtRes] = await Promise.all([
        fetch("/api/drivers", { cache: "no-store" }),
        fetch("/api/vehicles", { cache: "no-store" }),
        fetch("/api/routes", { cache: "no-store" }),
      ]);
      const [drvJson, vehJson, rtJson] = await Promise.all([
        drvRes.json(),
        vehRes.json(),
        rtRes.json(),
      ]);
      if (!drvRes.ok) throw new Error(drvJson.error || "Failed to load drivers");
      setDrivers(drvJson.drivers || []);
      setVehicles(
        (vehJson.vehicles || []).map((v: { id: string; regNo: string }) => ({
          id: v.id,
          label: v.regNo,
        }))
      );
      setRoutes(
        (rtJson.routes || []).map((r: { id: string; name: string }) => ({
          id: r.id,
          label: r.name,
        }))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load drivers");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function switchList(type: DriverType) {
    setListType(type);
    setSearch("");
    setStatusFilter("");
    setComplianceFilter("");
  }

  function openAdd(type: DriverType) {
    setError(null);
    setDocumentFiles({});
    setEditing(null);
    setDriverType(type);
    setProfile(type === "standard" ? { policeVerificationStatus: "PENDING" } : {});
    setForm({
      email: "",
      vehicleId: "",
      routeId: "",
      active: true,
    });
    setMode("add");
  }

  async function openDriver(d: DriverItem, nextMode: "view" | "edit") {
    setOpening(true);
    setError(null);
    try {
      const response = await fetch(`/api/drivers/${encodeURIComponent(d.id)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load driver profile");
      const values: ProfileValues = {
        ...Object.fromEntries(Object.entries(data.driver).filter(([, value]) => typeof value === "string")),
        ...data.profile,
      };
      values.policeVerificationStatus ??= values.policeVerified;
      setProfile(values);
      setEditing({ ...d, documents: data.driver.documents });
      setDriverType(d.driverType ?? "standard");
      setDocumentFiles({});
      setForm({
        email: data.driver.email || "",
        vehicleId: d.assignedVehicleId || "",
        routeId: d.assignedRouteId || "",
        active: d.active,
      });
      setMode(nextMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load driver profile");
    } finally {
      setOpening(false);
    }
  }

  async function saveForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const url = editing ? `/api/drivers/${editing.id}` : "/api/drivers";
      const method = editing ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: profile.name,
          phone: profile.phone,
          address: profile.address,
          ...(!editing && { driverType, licenceExpiry: "", badgeExpiry: "", policeExpiry: "", medicalExpiry: "", policeVerified: "Pending" }),
          ...(driverType === "standard" && {
            email: form.email,
            employeeId: profile.employeeId,
            licenceNo: profile.licenceNo,
            licenceExpiry: profile.licenceExpiry || "",
            policeExpiry: profile.policeExpiry || "",
            medicalExpiry: profile.medicalExpiry || "",
            profile,
            vehicleId: form.vehicleId || null,
            ...(mode === "edit" && { routeId: form.routeId || null }),
            active: form.active,
          }),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save driver");
      setEditing(data.driver);
      await uploadDriverDocuments(data.driver.id, documentFiles);
      setDocumentFiles({});
      setNotice(data.message || "Driver saved");
      setMode(null);
      if (mode === "add") switchList(driverType);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save driver");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(d: DriverItem) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/drivers/${d.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !d.active }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotice(data.message || "Driver status updated");
      await load();
    } else {
      setError(data.error || "Update failed");
    }
  }

  async function removeDriver(d: DriverItem) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/drivers/${d.id}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) {
      setNotice(data.message || "Driver removed");
      await load();
    } else {
      setError(data.error || "Delete failed");
    }
  }

  const listed = drivers.filter(d => (d.driverType ?? "standard") === listType);
  const filtered = listed.filter((d) => {
    if (statusFilter && d.active !== (statusFilter === "active")) return false;
    if (listType === "standard" && complianceFilter && (d.complianceStatus || "Not recorded") !== complianceFilter) return false;
    const q = search.trim().toLowerCase();
    return !q || [d.name, d.email, d.phone, d.licenceNo, d.employeeId, d.city, d.address].join(" ").toLowerCase().includes(q);
  });

  const columns: TableColumn<DriverItem>[] = [
    {
      key: "name",
      label: "Driver",
      render: (d) => (
        <div>
          <AttendancePersonButton personType="driver" personId={d.id} label={d.name} />
          {listType === "standard" && <div className="muted" style={{ fontSize: 12 }}>
            {[d.employeeId, d.city, d.email].filter(Boolean).join(" · ")}
          </div>}
        </div>
      ),
    },
    { key: "phone", label: "Phone" },
    {
      key: "licenceNo",
      label: "License & Expiry",
      render: (d) => (
        <div>
          <div>{d.licenceNo || "—"}</div>
          <div className="muted" style={{ fontSize: 11.5 }}>Exp: {d.licenceExpiry || "—"}</div>
        </div>
      ),
    },
    {
      key: "assignedVehicleRegNo",
      label: "Assigned Vehicle",
      render: (d) => d.assignedVehicleRegNo ? <span className="plate">{d.assignedVehicleRegNo}</span> : "Unassigned",
    },
    {
      key: "assignedRouteName",
      label: "Assigned Route",
      render: (d) => d.assignedRouteName || "Unassigned",
    },
    {
      key: "active",
      label: "Status",
      render: (d) => (
        <span className={`chip ${d.active ? "ok" : "bad"}`}>
          {d.active ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "complianceStatus",
      label: "Compliance",
      render: (d) => <DriverStatusBadge value={d.complianceStatus} />,
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (d) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" disabled={opening} onClick={() => void openDriver(d, "view")}>View</button>
          <button type="button" className="btn sm" disabled={opening} onClick={() => void openDriver(d, "edit")}>Edit</button>
          <button type="button" className="btn sm" onClick={() => void toggleStatus(d)}>
            {d.active ? "Deactivate" : "Activate"}
          </button>
          <button type="button" className="btn sm danger" onClick={() => void removeDriver(d)}>
            Remove
          </button>
        </div>
      ),
    },
  ];
  const virtual = driverType === "virtual";
  const driverLabel = virtual ? "Virtual Driver" : "Driver";
  const title = mode === "view" ? editing?.name : `${mode === "add" ? "Add" : "Edit"} ${driverLabel}`;
  const visibleColumns = listType === "virtual"
    ? columns.filter(column => ["name", "phone", "active", "actions"].includes(column.key))
    : columns;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Driver Management</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Maintain school drivers, driving licenses, vehicle pairings, and route assignments.
          </p>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn pri" disabled={opening} onClick={() => openAdd("standard")}>+ Add Driver</button>
          <button type="button" className="btn" disabled={opening} onClick={() => openAdd("virtual")}>+ Add Virtual Driver</button>
        </div>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <DataTable
        columns={visibleColumns}
        rows={filtered}
        rowKey={(d) => d.id}
        loading={loading}
        emptyText="No drivers found."
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={listType === "virtual" ? "Search name, phone or address" : "Search name, ID, phone, city or license"}
        toolbarRight={<>
          <div className="row" role="group" aria-label="Driver type" style={{ gap: 4 }}>
            <button type="button" className={`btn sm ${listType === "standard" ? "pri" : ""}`}
              aria-pressed={listType === "standard"} onClick={() => switchList("standard")}>Regular Drivers</button>
            <button type="button" className={`btn sm ${listType === "virtual" ? "pri" : ""}`}
              aria-pressed={listType === "virtual"} onClick={() => switchList("virtual")}>Virtual Drivers</button>
          </div>
          <select aria-label="Filter by driver status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
          </select>
          {listType === "standard" && (
            <select aria-label="Filter by compliance" value={complianceFilter} onChange={e => setComplianceFilter(e.target.value)}>
              <option value="">All compliance statuses</option>
              {[...new Set(listed.map(d => d.complianceStatus || "Not recorded"))].sort().map(status => <option key={status}>{status}</option>)}
            </select>
          )}
        </>}
      />

      {mode && (
        <div className="modal-bg" onClick={() => { if (!saving) setMode(null); }}>
          <div className={`modal ${styles.dialog}`} role="dialog" aria-modal="true" aria-labelledby="driver-dialog-heading"
            onClick={e => e.stopPropagation()} onKeyDown={e => {
              if (e.key === "Escape" && !saving) setMode(null);
            }}>
            <header className={styles.dialogHeader}>
              <h3 id="driver-dialog-heading">{title}</h3>
              <button type="button" className="btn sm" autoFocus disabled={saving} onClick={() => setMode(null)}>Close</button>
            </header>
            {mode === "view" ? (
              <div className={styles.dialogBody}>
                <DriverFields virtual={virtual} values={profile} driverId={editing?.id} documents={editing?.documents || []} />
                <div className={styles.footer}>
                  <button type="button" className="btn pri" onClick={() => setMode("edit")}>Edit {driverLabel}</button>
                </div>
              </div>
            ) : (
              <form onSubmit={saveForm} className={styles.dialogBody}>
                {error && <p role="alert" className={styles.error}>{error}</p>}
                <DriverFields virtual={virtual} values={profile} driverId={editing?.id} documents={editing?.documents || []}
                  edit={{ files: documentFiles, onFilesChange: setDocumentFiles, saving,
                    onChange: (key, value) => setProfile(current => ({ ...current, [key]: value })) }} />
                {!virtual && (
                  <fieldset className={`admin-form-grid ${styles.assignments}`} disabled={saving}>
                    <legend>Account & Assignments</legend>
                    <label className="admin-field">Email
                      <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
                    </label>
                    <label className="admin-field">Status
                      <select value={form.active ? "active" : "inactive"} onChange={e => setForm({ ...form, active: e.target.value === "active" })}>
                        <option value="active">Active</option><option value="inactive">Inactive</option>
                      </select>
                    </label>
                    <label className="admin-field">Assign Vehicle
                      <select value={form.vehicleId} onChange={e => setForm({ ...form, vehicleId: e.target.value })}>
                        <option value="">Unassigned</option>
                        {vehicles.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
                      </select>
                    </label>
                    {mode === "edit" && (
                      <label className="admin-field">Assign Route
                        <select value={form.routeId} onChange={e => setForm({ ...form, routeId: e.target.value })}>
                          <option value="">Unassigned</option>
                          {routes.map(route => <option key={route.id} value={route.id}>{route.label}</option>)}
                        </select>
                      </label>
                    )}
                  </fieldset>
                )}
                <div className={styles.footer}>
                  <button type="button" className="btn" disabled={saving} onClick={() => setMode(null)}>Cancel</button>
                  <button type="submit" className="btn pri" disabled={saving}>
                    {saving ? "Saving…" : mode === "edit" ? `Update ${driverLabel}` : `Add ${driverLabel}`}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
