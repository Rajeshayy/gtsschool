import "server-only";

import { createHash, X509Certificate } from "node:crypto";
import { checkServerIdentity } from "node:tls";
import { Pool } from "pg";

const projectHost = "db.loepvqirejlkgsewzzkx.supabase.co";
const projectUrl = "https://loepvqirejlkgsewzzkx.supabase.co";
const role = "premia_directory_reader";

let pool: Pool | undefined;
type DirectoryRow = { name: string; cls: string; route: string };

export function usesPostgresTransportDirectory() {
  return process.env.TRANSPORT_DIRECTORY_BACKEND === "postgres";
}

function directoryPool() {
  if (pool) return pool;
  try {
    if (process.env.NEXT_PUBLIC_SUPABASE_URL !== projectUrl) throw Error();
    const url = new URL(process.env.SUPABASE_DIRECTORY_DATABASE_URL ?? "");
    const ca = process.env.SUPABASE_DIRECTORY_CA ?? "";
    const cert = new X509Certificate(ca);
    const pin = process.env.SUPABASE_DIRECTORY_CA_SHA256;
    if (url.protocol !== "postgresql:" || url.hostname !== projectHost || url.username !== role ||
        (url.port || "5432") !== "5432" || url.pathname !== "/postgres" || url.hash ||
        url.search !== "?sslmode=verify-full" || !url.password || !cert.ca ||
        (ca.match(/-----BEGIN CERTIFICATE-----/g) ?? []).length !== 1 ||
        createHash("sha256").update(cert.raw).digest("hex") !== pin) throw Error();

    pool = new Pool({
      host: projectHost, port: 5432, database: "postgres", user: role, password: decodeURIComponent(url.password),
      ssl: { ca, rejectUnauthorized: true, servername: projectHost, minVersion: "TLSv1.2",
        checkServerIdentity: (_, peer) => checkServerIdentity(projectHost, peer) },
      max: 4, connectionTimeoutMillis: 5000, query_timeout: 8000,
    });
    // A transient network error on an idle pooled connection cannot crash Next.js.
    pool.on("error", () => console.error("The transport directory database connection closed unexpectedly."));
    return pool;
  } catch {
    throw new Error("The PostgreSQL transport directory is not configured for the approved project.");
  }
}

export async function listExternalTransportStudents(actorId: string): Promise<DirectoryRow[]> {
  const result = await directoryPool().query<DirectoryRow>(
    "select name, cls, route from transport_api.external_student_directory($1)", [actorId],
  );
  return result.rows.map(({ name, cls, route }) => ({ name, cls, route }));
}
