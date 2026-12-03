import "server-only";

import { createHash, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { checkServerIdentity } from "node:tls";
import { Pool, type PoolClient } from "pg";
import { isRole, type Role } from "@/lib/db/types";

const host = "db.loepvqirejlkgsewzzkx.supabase.co";
const runtimeRole = "premia_runtime";
let pool: Pool | undefined;

function runtimePool(): Pool {
  if (pool) return pool;
  try {
    const url = new URL(process.env.SUPABASE_RUNTIME_DATABASE_URL ?? "");
    const password = decodeURIComponent(url.password);
    if (process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://loepvqirejlkgsewzzkx.supabase.co" ||
        url.protocol !== "postgresql:" || url.hostname !== host ||
        (url.port || "5432") !== "5432" || url.pathname !== "/postgres" ||
        url.username !== runtimeRole || !password || url.hash || url.search !== "?sslmode=verify-full") {
      throw new Error();
    }
    const ca = process.env.SUPABASE_RUNTIME_DB_CA ||
      readFileSync(process.env.SUPABASE_RUNTIME_DB_CA_FILE ?? "", "utf8");
    const certificate = new X509Certificate(ca);
    if (!certificate.ca || (ca.match(/-----BEGIN CERTIFICATE-----/g) ?? []).length !== 1 ||
        createHash("sha256").update(certificate.raw).digest("hex") !== process.env.SUPABASE_RUNTIME_DB_CA_SHA256) {
      throw new Error();
    }
    pool = new Pool({
      host, port: 5432, database: "postgres", user: runtimeRole, password,
      ssl: {
        ca, rejectUnauthorized: true, servername: host, minVersion: "TLSv1.2",
        checkServerIdentity: (_, peer) => checkServerIdentity(host, peer),
      },
      options: "-c search_path=pg_catalog",
      max: 4, connectionTimeoutMillis: 5000, statement_timeout: 10000,
      idle_in_transaction_session_timeout: 15000,
    });
    pool.on("error", () => console.error("A pooled application database connection closed unexpectedly."));
    return pool;
  } catch {
    throw new Error("The Supabase runtime database configuration is invalid.");
  }
}

type RuntimeActor = { id: string; schoolId: string; role: Role };

export function queryRuntimeAccount<T extends import("pg").QueryResultRow>(
  query: "login" | "session" | "register" | "adminCreate" | "accounts" | "manage" | "studentRead" | "studentWrite" | "attendanceRead" | "attendanceWrite", values: unknown[],
) {
  const statements = {
    login: "select * from premia_auth.login_account($1)",
    session: "select * from premia_auth.session_account($1, $2)",
    register: "select * from premia_auth.register_account($1, $2, $3, $4, $5, $6, $7)",
    adminCreate: "select * from premia_auth.admin_create_account($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
    accounts: "select * from premia_auth.managed_accounts($1,$2,$3)",
    manage: "select premia_auth.manage_account($1,$2,$3,$4,$5,$6) as payload",
    studentRead: "select premia_auth.student_workspace($1,$2) as payload",
    studentWrite: "select premia_auth.save_student_workspace($1,$2,$3,$4,$5) as payload",
    attendanceRead: "select premia_auth.attendance_workspace($1,$2) as payload",
    attendanceWrite: "select premia_auth.save_attendance_workspace($1,$2,$3,$4) as payload",
  };
  return runtimePool().query<T>(statements[query], values);
}

/** Use only verified identities from the server session, never values from a request body. */
export async function withSchoolTransaction<T>(
  actor: RuntimeActor,
  access: "read" | "write",
  run: (client: Pick<PoolClient, "query">) => Promise<T>,
): Promise<T> {
  if (!actor.id || !actor.schoolId || !isRole(actor.role)) {
    throw new Error("A verified school account is required.");
  }
  const client = await runtimePool().connect();
  let discard = false;
  try {
    await client.query(access === "read" ? "begin read only" : "begin");
    await client.query(
      "select set_config('premia.actor_id', $1, true), set_config('premia.school_id', $2, true), set_config('premia.actor_role', $3, true)",
      [actor.id, actor.schoolId, actor.role],
    );
    const result = await run(client);
    await client.query("commit");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
