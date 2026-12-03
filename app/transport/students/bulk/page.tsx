"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { StudentBulkUpload } from "@/components/admin/StudentBulkUpload";

export default function BulkTransportStudentsPage() {
  const router = useRouter();
  const [routes, setRoutes] = useState<{ id: string; name: string }[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/transport/routes?status=active", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error();
        setRoutes((await response.json()).routes);
      })
      .catch(() => { if (!controller.signal.aborted) setError("Could not load transport routes. Refresh to retry."); });
    return () => controller.abort();
  }, []);
  const close = () => router.push("/transport/students");
  return <section>
    <h1>Bulk Student Upload</h1>
    {error ? <p role="alert">{error}</p> : !routes ? <p role="status">Loading transport routes…</p> :
      <StudentBulkUpload routes={routes} onClose={close} onImported={close} />}
  </section>;
}
