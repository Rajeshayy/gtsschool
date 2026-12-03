"use client";

import { useEffect, useState } from "react";
import { PageTitle } from "@/app/external-transport/WorkspaceView";
import styles from "@/app/external-transport/supervisor.module.css";

type Student = { name: string; cls: string; route: string };

export function ExternalTransportStudents() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [route, setRoute] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let controller: AbortController | undefined;
    async function load() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const res = await fetch("/api/external-transport/students", { cache: "no-store", signal: current.signal });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Unable to load students.");
        if (!current.signal.aborted) {
          setStudents(data.students);
          setError("");
        }
      } catch (err) {
        if (!current.signal.aborted) {
          setStudents([]);
          setError(err instanceof Error ? err.message : "Unable to load students.");
        }
      } finally {
        if (!current.signal.aborted) setLoading(false);
      }
    }
    setLoading(true);
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [revision]);

  const routes = [...new Set(students.map(student => student.route))].sort();
  const search = query.trim().toLowerCase();
  const visible = students.filter(student =>
    (!route || student.route === route) &&
    [student.name, student.cls, student.route].join(" ").toLowerCase().includes(search));

  return <div className={styles.stack}>
    <PageTitle title="Student Directory" description="Find students by name, class, or assigned route.">
      <button className={styles.refresh} disabled={loading} onClick={() => setRevision(value => value + 1)}>
        {loading ? "Refreshing…" : "Refresh"}
      </button>
    </PageTitle>
    <section className={styles.panel} aria-labelledby="directory-title" aria-busy={loading}>
      <div className={styles.panelHeading}>
        <h2 id="directory-title">Student transport assignments</h2>
        {!loading && !error && <span>{visible.length} students</span>}
      </div>
      <div className={styles.filters}>
        <label>Search directory<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label>Route<select value={route} onChange={event => setRoute(event.target.value)}>
          <option value="">All routes</option>{routes.map(item => <option key={item}>{item}</option>)}
        </select></label>
      </div>
      {error && <p className={styles.empty} role="alert">{error}</p>}
      {loading && <p className={styles.empty}>Loading students…</p>}
      {!loading && !error && <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead><tr><th scope="col">Student Name</th><th scope="col">Class</th><th scope="col">Route</th></tr></thead>
          <tbody>
            {visible.map((student, index) => <tr key={index}><th scope="row">{student.name}</th><td>{student.cls}</td><td>{student.route}</td></tr>)}
            {!visible.length && <tr><td colSpan={3}>No students found.</td></tr>}
          </tbody>
        </table>
      </div>}
    </section>
  </div>;
}
