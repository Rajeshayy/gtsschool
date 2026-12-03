"use client";

import { useState, type FormEvent } from "react";
import { studentColumns, studentFieldOrder, STUDENT_FILE_LIMIT, type StudentImportPreview, type StudentImportRow } from "@/lib/transport/student-import";
import styles from "./student-bulk.module.css";

type ImportResult = { index: number; code: string; name: string; status: string; errors: string[] };
type ImportTotals = { imported: number; skipped: number; duplicate: number; failed: number };
type PreviewRow = StudentImportPreview & { selected: boolean; changed?: boolean };

export function StudentBulkUpload({ routes, onClose, onImported }: {
  routes: { id: string; name: string; active?: boolean }[];
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const [report, setReport] = useState<{ totals: ImportTotals; results: ImportResult[] }>();
  const [file, setFile] = useState<File>();
  const [allowAI, setAllowAI] = useState(false);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"preview" | "import" | null>(null);
  const activeRoutes = routes.filter(route => route.active !== false);
  const selectedCount = rows.filter(row => row.selected).length;

  async function previewFile(event: FormEvent) {
    event.preventDefault();
    if (busy || !file) return;
    if (file.size > STUDENT_FILE_LIMIT) {
      setError("Choose a file up to 10 MB.");
      return;
    }
    setBusy("preview");
    setError("");
    setWarnings([]);
    setRows([]);
    setReport(undefined);
    const form = new FormData();
    form.set("file", file);
    form.set("allowAI", String(allowAI));
    try {
      const response = await fetch("/api/students/bulk", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to preview the upload.");
      const preview = (data.preview as StudentImportPreview[]).sort((a, b) =>
        (a.routeName || "\uffff").localeCompare(b.routeName || "\uffff"));
      setRows(preview.map(item => ({ ...item, selected: !item.errors.length })));
      setWarnings(data.warnings || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to preview the upload.");
    } finally {
      setBusy(null);
    }
  }

  function update(index: number, values: Partial<StudentImportRow>) {
    setRows(current => current.map((item, i) => i === index ? {
      ...item, row: { ...item.row, ...values }, changed: true,
    } : item));
  }

  async function importSelected() {
    if (busy || !rows.length || report) return;
    setBusy("import");
    setError("");
    try {
      const response = await fetch("/api/students/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import", rows: rows.map(item => ({ ...item.row, selected: item.selected })) }),
      });
      const data = await response.json();
      if (!response.ok) {
        const preview: StudentImportPreview[] | undefined = data.preview;
        if (preview) setRows(current => {
          let index = 0;
          return current.map(item => item.selected ? { ...preview[index++], selected: true } : item);
        });
        throw new Error(data.error || "Unable to import students.");
      }
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to import students.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadErrors() {
    if (!report) return;
    const { utils, writeFile } = await import("xlsx");
    const sheet = utils.aoa_to_sheet([["Preview row", "Admission number", "Student name", "Result", "Reason"],
      ...report.results.filter(row => row.status !== "imported")
        .map(row => [row.index, row.code, row.name, row.status, row.errors.join(" ")])]);
    const book = utils.book_new();
    utils.book_append_sheet(book, sheet, "Import errors");
    writeFile(book, "student-import-errors.xlsx");
  }

  function close() {
    if (busy) return;
    if (report) onImported(report.totals.imported);
    else onClose();
  }

  return <div className="modal-bg" onClick={() => { close(); }}>
    <div className={`modal ${styles.dialog}`} role="dialog" aria-modal="true" aria-labelledby="bulk-students-title"
      onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === "Escape") close(); }}>
      <div className={styles.header}>
        <h3 id="bulk-students-title">Bulk Student Upload</h3>
        <button type="button" className="btn sm" autoFocus disabled={Boolean(busy)} onClick={close}>Close</button>
      </div>
      <div className={styles.body}>
        <form className={styles.upload} onSubmit={previewFile}>
          <p>
            <a href="/api/students/sample" download>Download sample upload file (CSV)</a>
            <span className="muted"> — Includes 10 fictional students with configured route IDs and stops, or no transport if no route has stops. Replace sample names and fill in parent details before importing. Leave Student ID blank to generate it.</span>
          </p>
          <label className="admin-field">
            Student list (.xlsx, .xls, .csv or .pdf)
            <input type="file" accept=".xlsx,.xls,.csv,.pdf" required disabled={Boolean(busy)} onChange={e => {
              setFile(e.target.files?.[0]);
              setRows([]);
    setReport(undefined);
              setWarnings([]);
              setError("");
            }} />
          </label>
          <p className="muted">
            Use the same headings as the student form. Leave Student ID blank to generate it at import. A worksheet named for its bus route can use that name in place of an Assigned Route column. Maximum 10 MB and 500 student rows.
          </p>
          <label className={styles.checkbox}>
            <input type="checkbox" checked={allowAI} disabled={Boolean(busy)} onChange={e => setAllowAI(e.target.checked)} />
            Use AI for Excel worksheets with unfamiliar headers
          </label>
          <p className="muted">PDFs and Excel worksheets sent for AI extraction are processed by OpenAI.</p>
          <button type="submit" className="btn pri" disabled={!file || Boolean(busy)}>
            {busy === "preview" ? "Reading document…" : "Preview Upload"}
          </button>
        </form>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {warnings.length > 0 && <ul className={styles.warning}>{warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul>}
        {report && <section aria-live="polite">
          <h4>Import results</h4>
          <p>Imported {report.totals.imported} · Skipped {report.totals.skipped} · Duplicate {report.totals.duplicate} · Failed {report.totals.failed}</p>
          {report.results.some(row => row.status !== "imported") && <button type="button" className="btn" onClick={() => void downloadErrors()}>Download error report</button>}
        </section>}
        {rows.length > 0 && !report && <>
          <div>
            <h4>Review students by route</h4>
            <p className="muted" aria-live="polite">
              {selectedCount} of {rows.length} rows selected. Correct or leave out flagged rows. Selected rows are checked again when you import.
            </p>
          </div>
          <div className="admin-table-wrap">
            <table className={styles.preview}>
              <thead><tr>
                <th>
                  <label className={styles.checkbox}>
                    <input type="checkbox" aria-label="Select all records"
                      checked={rows.length > 0 && selectedCount === rows.length}
                      ref={input => { if (input) input.indeterminate = selectedCount > 0 && selectedCount < rows.length; }}
                      disabled={Boolean(busy)}
                      onChange={e => {
                        const selected = e.target.checked;
                        setRows(current => current.map(item => ({ ...item, selected })));
                      }} />
                    Select all
                  </label>
                </th>
                {studentFieldOrder.map(key => <th key={key}>{studentColumns[key]}</th>)}
                <th>Validation</th>
              </tr></thead>
              <tbody>
                {rows.map(({ row, errors, selected, changed }, index) => (
                  <tr key={index}>
                    <td><input type="checkbox" aria-label={`Import row ${index + 1}`} checked={selected} disabled={Boolean(busy)}
                      onChange={e => {
                        const checked = e.target.checked;
                        setRows(current => current.map((item, i) => i === index ? { ...item, selected: checked } : item));
                      }} /></td>
                    {studentFieldOrder.map(key => <td key={key}>
                      {key === "route" ? <>
                        <select aria-label={`${studentColumns[key]}, row ${index + 1}`} value={row.routeId} disabled={Boolean(busy)}
                          onChange={e => update(index, { routeId: e.target.value, ...(e.target.value ? {} : { route: "" }) })}>
                          <option value="">Unassigned</option>
                          {activeRoutes.map(route => <option key={route.id} value={route.id}>{route.name}</option>)}
                        </select>
                        {row.route && !row.routeId && <small className="muted">Source: {row.route}</small>}
                      </> : <input aria-label={`${studentColumns[key]}, row ${index + 1}`} value={row[key]} disabled={Boolean(busy)}
                        placeholder={key === "studentCode" ? "Auto-generated if blank" : undefined}
                        onChange={e => update(index, { [key]: e.target.value })} />}
                    </td>)}
                    <td>{changed ? <span className="chip warn">Recheck on import</span> : errors.length ? (
                      <ul className={styles.rowErrors}>{errors.map(message => <li key={message}>{message}</li>)}</ul>
                    ) : <span className="chip ok">Ready</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={styles.footer}>
            <button type="button" className="btn pri" disabled={Boolean(busy)} onClick={() => void importSelected()}>
              {busy === "import" ? "Importing…" : `Process ${rows.length} rows`}
            </button>
          </div>
        </>}
      </div>
    </div>
  </div>;
}
