"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import styles from "./supervisor.module.css";

export function RefreshWorkspace({ auto = false }: { auto?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!auto) return;
    const refresh = () => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [auto, router]);

  return <button className={styles.refresh} type="button" disabled={pending}
    onClick={() => startTransition(() => router.refresh())}>
    <span aria-hidden="true" data-spinning={pending}>↻</span> {pending ? "Refreshing…" : "Refresh"}
  </button>;
}
