"use client";
import { AttendancePersonButton } from "@/components/transport/AttendanceDetailsModal";
import { DriverDocumentInput, DriverDocumentsFields, uploadDriverDocuments, type DriverDocumentFiles } from "@/components/admin/DriverDocumentsFields";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";
import { DriverProfileDetails, DriverProfileFields, DriverStatusBadge, type ProfileValues } from "@/components/transport/DriverProfile";
import type { DriverDocument } from "@/lib/driver-documents";

type DriverStatus = "Available" | "On Trip" | "Off Duty" | "Inactive";

const coreProfileFields: Record<string, "fullName" | "employeeId" | "phone" | "address" | "licenceNo" | "licenceExpiry" | undefined> = {
  name: "fullName",
  employeeId: "employeeId",
  phone: "phone",
  address: "address",
  licenceNo: "licenceNo",
  licenceExpiry: "licenceExpiry",
};

interface DriverItem {
  id: string;
  employeeId: string;
  name: string;
  email?: string;
  phone: string;
  address?: string;
  experience?: string;
  licenceNo: string;
  licenceExpiry: string;
  vendor?: string;
  city?: string;
  complianceStatus?: string;
  badgeNo?: string;
  badgeExpiry?: string;
  policeVerified?: string;
  policeExpiry?: string;
  medicalExpiry?: string;
  documents?: DriverDocument[];
  licenseExpired: boolean;
  availabilityStatus: DriverStatus;
  active: boolean;
  accountStatus?: "ACTIVE" | "INACTIVE";
  linkedUserId?: string | null;
  assignedVehicleId: string | null;
  assignedVehicleRegNo: string | null;
  assignedRouteId: string | null;
  assignedRouteName: string | null;
  tripsCount: number;
}

interface RefOption {
  id: string;
  label: string;
}

interface DriverHistoryPayload {
  driver: DriverItem;
  profile: ProfileValues;
  tripHistory: { id: string; date: string; shift: string; routeName: string; vehicleRegNo: string; status: string }[];
}

function EyeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.4 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.6 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  );
}

export default function TransportDriversPage() {
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [buses, setBuses] = useState<RefOption[]>([]);
  const [routes, setRoutes] = useState<RefOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [vendorFilter, setVendorFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [complianceFilter, setComplianceFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DriverItem | null>(null);
  const [historyData, setHistoryData] = useState<DriverHistoryPayload | null>(null);
  const [saving, setSaving] = useState(false);
  const [documentFiles, setDocumentFiles] = useState<DriverDocumentFiles>({});
  const [profile, setProfile] = useState<ProfileValues>({});
  const [viewing, setViewing] = useState<DriverItem | null>(null);
  const [details, setDetails] = useState<DriverHistoryPayload | null>(null);
  const [detailError, setDetailError] = useState("");

  // Eye icon toggles for password fields
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [form, setForm] = useState({
    fullName: "",
    employeeId: "",
    phone: "",
    address: "",
    experience: "",
    email: "",
    password: "",
    confirmPassword: "",
    licenceNo: "",
    licenceExpiry: "",
    vehicleId: "",
    routeId: "",
    availabilityStatus: "Available" as DriverStatus,
  });

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setSearch(q);
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [drvRes, busRes, rtRes] = await Promise.all([
        fetch("/api/transport/drivers", { cache: "no-store", signal }),
        fetch("/api/transport/buses", { cache: "no-store", signal }),
        fetch("/api/transport/routes", { cache: "no-store", signal }),
      ]);
      const [drvJson, busJson, rtJson] = await Promise.all([
        drvRes.json(),
        busRes.json(),
        rtRes.json(),
      ]);
      if (!drvRes.ok) throw new Error(drvJson.error || "Failed to load drivers");
      setDrivers(drvJson.drivers || []);
      setBuses(
        (busJson.buses || []).map((b: { id: string; regNo: string; status: string }) => ({
          id: b.id,
          label: `${b.regNo} (${b.status})`,
        }))
      );
      setRoutes(
        (rtJson.routes || []).map((r: { id: string; name: string }) => ({
          id: r.id,
          label: r.name,
        }))
      );
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof Error ? e.message : "Failed to load drivers");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (!viewing) return;
    const controller = new AbortController();
    fetch(`/api/transport/drivers/${viewing.id}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load driver profile.");
        if (!controller.signal.aborted) setDetails(data);
      })
      .catch(err => { if (!controller.signal.aborted) setDetailError(err.message); });
    return () => controller.abort();
  }, [viewing]);

  function openAdd() {
    setProfile({ policeVerificationStatus: "PENDING" });
    setDocumentFiles({});
    setEditing(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setForm({
      fullName: "",
      employeeId: "",
      phone: "",
      address: "",
      experience: "",
      email: "",
      password: "",
      confirmPassword: "",
      licenceNo: "",
      licenceExpiry: "",
      vehicleId: "",
      routeId: "",
      availabilityStatus: "Available",
    });
    setModalOpen(true);
    setError(null);
  }

  function openEdit(d: DriverItem, savedProfile: ProfileValues) {
    const { badgeNo, badgeExpiry, policeVerified, policeExpiry, medicalExpiry } = d;
    setProfile({ ...savedProfile, badgeNo, badgeExpiry, policeExpiry, medicalExpiry,
      policeVerificationStatus: savedProfile.policeVerificationStatus ?? policeVerified,
      profileImageUpdatedAt: d.documents?.filter(document => document.kind === "profile").at(-1)?.uploadedAt });
    setDocumentFiles({});
    setEditing(d);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setForm({
      fullName: d.name,
      employeeId: d.employeeId || "",
      phone: d.phone,
      address: d.address || "",
      experience: d.experience || "",
      email: d.email || "",
      password: "",
      confirmPassword: "",
      licenceNo: d.licenceNo || "",
      licenceExpiry: d.licenceExpiry || "",
      vehicleId: d.assignedVehicleId || "",
      routeId: d.assignedRouteId || "",
      availabilityStatus: d.availabilityStatus,
    });
    setViewing(null);
    setModalOpen(true);
    setError(null);
  }

  function openProfile(d: DriverItem) {
    setDetails(null);
    setDetailError("");
    setViewing(d);
  }

  async function fetchAndEdit(d: DriverItem) {
    setError(null);
    try {
      const response = await fetch(`/api/transport/drivers/${d.id}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load driver profile.");
      openEdit(data.driver, data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load driver profile.");
    }
  }

  async function openHistory(d: DriverItem) {
    setError(null);
    const res = await fetch(`/api/transport/drivers/${d.id}`, { cache: "no-store" });
    const data = await res.json();
    if (res.ok) setHistoryData(data);
    else setError(data.error || "Failed to load trip history");
  }

  async function saveForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);

    // Client side validation
    if (!editing) {
      if (!form.email.trim()) {
        setError("Login email address is required.");
        setSaving(false);
        return;
      }
      if (!form.password) {
        setError("Password is required for driver account creation.");
        setSaving(false);
        return;
      }
      if (form.password.length < 6) {
        setError("Password must be at least 6 characters long.");
        setSaving(false);
        return;
      }
      if (form.password !== form.confirmPassword) {
        setError("Passwords do not match.");
        setSaving(false);
        return;
      }
    } else {
      if (form.password && form.password.length < 6) {
        setError("New password must be at least 6 characters long.");
        setSaving(false);
        return;
      }
      if (form.password && form.password !== form.confirmPassword) {
        setError("Passwords do not match.");
        setSaving(false);
        return;
      }
    }

    try {
      const url = editing ? `/api/transport/drivers/${editing.id}` : "/api/transport/drivers";
      const method = editing ? "PUT" : "POST";
      const payload: Record<string, unknown> = {
        fullName: form.fullName.trim(),
        employeeId: form.employeeId.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        experience: form.experience.trim(),
        email: form.email.trim().toLowerCase(),
        licenceNo: form.licenceNo.trim(),
        licenceExpiry: form.licenceExpiry,
        vehicleId: form.vehicleId || null,
        ...(editing ? { routeId: form.routeId || null } : {}),
        availabilityStatus: form.availabilityStatus,
        badgeNo: profile.badgeNo || "",
        badgeExpiry: profile.badgeExpiry || "",
        policeExpiry: profile.policeExpiry || "",
        medicalExpiry: profile.medicalExpiry || "",
        profile,
      };

      if (!editing || form.password) {
        payload.password = form.password;
        payload.confirmPassword = form.confirmPassword;
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save driver");
      setEditing(data.driver);
      await uploadDriverDocuments(data.driver.id, documentFiles);
      setDocumentFiles({});
      setNotice(data.message || "Driver account saved successfully");
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save driver");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(d: DriverItem) {
    setError(null);
    setNotice(null);
    const nextStatus: DriverStatus = d.active ? "Inactive" : "Available";
    const res = await fetch(`/api/transport/drivers/${d.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ availabilityStatus: nextStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update status");
      return;
    }
    setNotice(
      nextStatus === "Inactive"
        ? `Driver ${d.name} deactivated. Login access disabled.`
        : `Driver ${d.name} activated. Login access enabled.`
    );
    await load();
  }

  async function removeDriver(d: DriverItem) {
    if (!window.confirm(`Remove driver ${d.name} and deactivate linked user account?`)) return;
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/transport/drivers/${d.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Delete failed");
      return;
    }
    setNotice(data.message || "Driver removed");
    await load();
  }

  const columns: TableColumn<DriverItem>[] = [
    {
      key: "name",
      label: "Driver Name & ID",
      render: (d) => (
        <div>
          <AttendancePersonButton personType="driver" personId={d.id} label={d.name} />
          <div className="muted" style={{ fontSize: 12 }}>
            <span style={{ fontWeight: 600, color: "#4863aa" }}>{d.employeeId}</span>
            {d.phone ? ` · ${d.phone}` : ""}
          </div>
          {d.address && <div className="muted" style={{ fontSize: 11 }}>{d.address}</div>}
        </div>
      ),
    },
    {
      key: "vendor",
      label: "Vendor / City",
      render: d => <div>{d.vendor || "—"}<div className="muted">{d.city || "—"}</div></div>,
    },
    {
      key: "licenceNo",
      label: "License & Expiry",
      render: (d) => (
        <div>
          <div>{d.licenceNo || "—"}</div>
          <div
            style={{
              fontSize: 11.5,
              color: d.licenseExpired ? "#c12c2e" : "#6b6861",
              fontWeight: d.licenseExpired ? 700 : 400,
            }}
          >
            Exp: {d.licenceExpiry || "—"} {d.licenseExpired ? "(EXPIRED)" : ""}
          </div>
        </div>
      ),
    },
    {
      key: "complianceStatus",
      label: "Compliance",
      render: d => <DriverStatusBadge value={d.complianceStatus} />,
    },
    {
      key: "accountStatus",
      label: "Account Status",
      render: (d) => {
        const isActive = d.accountStatus === "ACTIVE" || (d.active && d.availabilityStatus !== "Inactive");
        return (
          <span
            className="chip"
            style={{
              backgroundColor: isActive ? "#ecfdf3" : "#fef2f2",
              color: isActive ? "#027a48" : "#b42318",
              borderColor: isActive ? "#abefc6" : "#fecdca",
              fontWeight: 700,
              fontSize: 11,
              letterSpacing: "0.5px",
            }}
          >
            {isActive ? "ACTIVE" : "INACTIVE"}
          </span>
        );
      },
    },
    {
      key: "availabilityStatus",
      label: "Driver Status",
      render: (d) => {
        const cls =
          d.availabilityStatus === "Available" || d.availabilityStatus === "On Trip"
            ? "ok"
            : d.availabilityStatus === "Off Duty"
            ? "warn"
            : "bad";
        return <span className={`chip ${cls}`}>{d.availabilityStatus}</span>;
      },
    },
    {
      key: "assignedVehicleRegNo",
      label: "Assigned Bus",
      render: (d) =>
        d.assignedVehicleRegNo ? (
          <span className="plate">{d.assignedVehicleRegNo}</span>
        ) : (
          <span className="muted">Unassigned</span>
        ),
    },
    {
      key: "assignedRouteName",
      label: "Assigned Route",
      render: (d) => d.assignedRouteName || <span className="muted">Unassigned</span>,
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (d) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => void openHistory(d)}>
            History ({d.tripsCount})
          </button>
          <button type="button" className="btn sm" onClick={() => openProfile(d)}>
            View
          </button>
          <button type="button" className="btn sm" onClick={() => void fetchAndEdit(d)}>
            Edit
          </button>
          <button
            type="button"
            className="btn sm"
            style={{
              backgroundColor: d.active ? "#fff1f0" : "#f6ffed",
              color: d.active ? "#cf1322" : "#389e0d",
              borderColor: d.active ? "#ffa39e" : "#b7eb8f",
            }}
            onClick={() => void toggleActive(d)}
          >
            {d.active ? "Deactivate" : "Activate"}
          </button>
          <button type="button" className="btn sm danger" onClick={() => void removeDriver(d)}>
            Remove
          </button>
        </div>
      ),
    },
  ];

  const query = search.trim().toLowerCase();
  const visibleDrivers = drivers.filter(d =>
    (statusFilter === "all" || d.availabilityStatus === statusFilter) &&
    (!vendorFilter || d.vendor === vendorFilter) &&
    (!cityFilter || d.city === cityFilter) &&
    (!complianceFilter || (d.complianceStatus || "Not recorded") === complianceFilter) &&
    (!query || [d.name, d.employeeId, d.email, d.phone, d.licenceNo, d.vendor, d.city,
      d.assignedVehicleRegNo].join(" ").toLowerCase().includes(query))
  );
  const filterOptions = [
    { label: "Vendor", value: vendorFilter, set: setVendorFilter, options: drivers.map(d => d.vendor) },
    { label: "City", value: cityFilter, set: setCityFilter, options: drivers.map(d => d.city) },
    { label: "Compliance", value: complianceFilter, set: setComplianceFilter,
      options: drivers.map(d => d.complianceStatus || "Not recorded") },
  ];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Driver Management</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Manage driver profiles, compliance records, and transport assignments.
          </p>
        </div>
        <button type="button" className="btn pri" onClick={openAdd}>
          + Add Driver
        </button>
      </div>

      {error && (
        <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>
          {notice}
        </div>
      )}

      <DataTable
        columns={columns}
        rows={visibleDrivers}
        rowKey={(d) => d.id}
        loading={loading}
        emptyText="No drivers match this filter."
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by name, ID, phone, vendor, or city"
        toolbarRight={
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          {filterOptions.map(({ label, value, set, options }) => (
            <select key={label} aria-label={`Filter drivers by ${label.toLowerCase()}`}
              value={value} onChange={event => set(event.target.value)}>
              <option value="">{label === "Compliance" ? "All compliance statuses" : `All ${label.toLowerCase() === "city" ? "cities" : "vendors"}`}</option>
              {[...new Set(options.filter(Boolean))].sort().map(option => <option key={option}>{option}</option>)}
            </select>
          ))}
          <select
            aria-label="Filter drivers by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
          >
            <option value="all">All Statuses</option>
            <option value="Available">Available</option>
            <option value="On Trip">On Trip</option>
            <option value="Off Duty">Off Duty</option>
            <option value="Inactive">Inactive</option>
          </select>
          </div>
        }
      />

      {modalOpen && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 660, maxHeight: "90vh", overflowY: "auto" }}
          >
            <div className="between" style={{ marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18 }}>
                  {editing ? `Edit Driver · ${editing.name}` : "Create New Driver & Login Account"}
                </h3>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                  {editing
                    ? "Update driver details, bus assignment, or reset password."
                    : "Create driver profile and secure DRIVER login credentials."}
                </p>
              </div>
              <button type="button" className="btn sm" onClick={() => setModalOpen(false)}>
                ✕
              </button>
            </div>

            <form onSubmit={saveForm} className="admin-form-grid" style={{ gap: 12 }}>
              {error && <p className="full" role="alert" style={{ color: "#b42318" }}>{error}</p>}
              <DriverProfileFields
                values={{ ...profile, ...form, name: form.fullName }}
                onChange={(key, value) => {
                  const formKey = coreProfileFields[key];
                  if (formKey) setForm(current => ({ ...current, [formKey]: value }));
                  else setProfile(current => ({ ...current, [key]: value }));
                }}
                fileFields={{
                  profileImage: <DriverDocumentInput kind="profile" driverId={editing?.id}
                    documents={editing?.documents || []} files={documentFiles} onChange={setDocumentFiles} disabled={saving} />,
                  louDocument: <DriverDocumentInput kind="lou" driverId={editing?.id}
                    documents={editing?.documents || []} files={documentFiles} onChange={setDocumentFiles} disabled={saving} />,
                  documentsUploaded: <DriverDocumentsFields driverId={editing?.id} files={documentFiles}
                    onChange={setDocumentFiles} disabled={saving} />,
                }}
              />

              <div className="full" style={{ borderBottom: "1px solid #e5e7eb", paddingBottom: 6 }}>
                <h4 style={{ margin: 0, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.5px", color: "#4863aa" }}>
                  Transport Assignments
                </h4>
              </div>

              <div className="admin-field">
                <label>Experience</label>
                <input
                  placeholder="e.g. 6 years"
                  value={form.experience}
                  onChange={(e) => setForm({ ...form, experience: e.target.value })}
                />
              </div>

              <div className="admin-field">
                <label>Driver Status</label>
                <select
                  value={form.availabilityStatus}
                  onChange={(e) =>
                    setForm({ ...form, availabilityStatus: e.target.value as DriverStatus })
                  }
                >
                  <option value="Available">Available</option>
                  <option value="On Trip">On Trip</option>
                  <option value="Off Duty">Off Duty</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div className="admin-field">
                <label>Assign Bus</label>
                <select
                  value={form.vehicleId}
                  onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}
                >
                  <option value="">-- Unassigned --</option>
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>

              {editing && (
              <div className="admin-field">
                <label>Assign Route</label>
                <select
                  value={form.routeId}
                  onChange={(e) => setForm({ ...form, routeId: e.target.value })}
                >
                  <option value="">-- Unassigned --</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              )}

              {/* SECTION: LOGIN CREDENTIALS */}
              <div
                className="full"
                style={{
                  borderTop: "1px solid #e5e7eb",
                  borderBottom: "1px solid #e5e7eb",
                  padding: "8px 0",
                  marginTop: 4,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <h4
                    style={{
                      margin: 0,
                      fontSize: 13,
                      textTransform: "uppercase",
                      letterSpacing: "0.5px",
                      color: "#4863aa",
                    }}
                  >
                    Driver Login Credentials
                  </h4>
                  <p className="muted" style={{ margin: "2px 0 0", fontSize: 11.5 }}>
                    Role is automatically assigned as <b>DRIVER</b>. Account will be linked to this profile.
                  </p>
                </div>
                <span
                  className="chip"
                  style={{ background: "#eff8ff", color: "#175cd3", borderColor: "#b2ddff", fontWeight: 700 }}
                >
                  ROLE: DRIVER
                </span>
              </div>

              <div className="admin-field full">
                <label>Login Email Address *</label>
                <input
                  type="email"
                  required={!editing}
                  placeholder="e.g. ramesh@premia.edu.in"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>

              <div className="admin-field">
                <label>
                  {editing ? "New Password (leave empty to keep current)" : "Password *"}
                </label>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <input
                    type={showPassword ? "text" : "password"}
                    required={!editing}
                    placeholder={editing ? "••••••••" : "Min 6 characters"}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    style={{ paddingRight: 40, width: "100%" }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    style={{
                      position: "absolute",
                      right: 10,
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      padding: 2,
                      display: "flex",
                      color: "#6b6861",
                    }}
                  >
                    {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                </div>
              </div>

              <div className="admin-field">
                <label>Confirm Password {editing && !form.password ? "" : "*"}</label>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    required={!editing || Boolean(form.password)}
                    placeholder="Re-enter password"
                    value={form.confirmPassword}
                    onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                    style={{ paddingRight: 40, width: "100%" }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    style={{
                      position: "absolute",
                      right: 10,
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      padding: 2,
                      display: "flex",
                      color: "#6b6861",
                    }}
                  >
                    {showConfirmPassword ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                </div>
              </div>

              <div
                className="full row"
                style={{ justifyContent: "flex-end", gap: 8, marginTop: 10, paddingTop: 10, borderTop: "1px solid #f2f0eb" }}
              >
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Saving..." : editing ? "Update Driver" : "Create Driver Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewing && (
        <div className="modal-bg" onClick={() => setViewing(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="driver-profile-title"
            onClick={event => event.stopPropagation()} onKeyDown={event => {
              if (event.key === "Escape") setViewing(null);
            }} style={{ maxWidth: 800, maxHeight: "90vh", overflowY: "auto" }}>
            <div className="between" style={{ marginBottom: 14, gap: 10 }}>
              <h3 id="driver-profile-title" style={{ margin: 0 }}>{viewing.name}</h3>
              <div className="row" style={{ gap: 8 }}>
                {details && <button type="button" className="btn pri" onClick={() => openEdit(details.driver, details.profile)}>Edit Driver</button>}
                <button type="button" className="btn" autoFocus onClick={() => setViewing(null)}>Close</button>
              </div>
            </div>
            {detailError ? <p role="alert">{detailError}</p> : details ? (
              <DriverProfileDetails driverId={details.driver.id} documents={details.driver.documents || []}
                values={{ ...details.profile, ...Object.fromEntries(Object.entries(details.driver)
                  .filter(([, value]) => typeof value === "string")) }} />
            ) : <p className="muted" role="status">Loading driver profile…</p>}
          </div>
        </div>
      )}

      {historyData && (
        <div className="modal-bg" onClick={() => setHistoryData(null)}>
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 580, maxHeight: "86vh", overflowY: "auto" }}
          >
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Driver Trip History · {historyData.driver.name}</h3>
              <button type="button" className="btn sm" onClick={() => setHistoryData(null)}>
                ✕
              </button>
            </div>
            {historyData.tripHistory.length === 0 ? (
              <p className="muted">No trips recorded for this driver yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Date & Shift</th>
                    <th>Route</th>
                    <th>Bus</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {historyData.tripHistory.map((t) => (
                    <tr key={t.id}>
                      <td>
                        {t.date} ({t.shift})
                      </td>
                      <td>{t.routeName}</td>
                      <td>{t.vehicleRegNo}</td>
                      <td>
                        <span className="chip">{t.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
