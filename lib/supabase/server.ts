import { findSessionAccount, usesPostgresAccounts } from "@/lib/auth/accounts";
import { isRole } from "@/lib/db/types";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/token";
import {
  getAlertsData,
  getPickupDropData,
  getProfilesForSchool,
  type Role,
} from "@/lib/db";

export type { Role };

function isLocalDevMode(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return !url || !key || key.includes("placeholder") || process.env.AUTH_MODE === "local";
}

type QueryFilter = { type: "eq" | "is" | "ilike"; col: string; val: unknown };
type QueryOrder = { col: string; ascending: boolean };

class LocalQueryBuilder {
  private table: string;
  private filters: QueryFilter[] = [];
  private orders: QueryOrder[] = [];
  private maxLimit: number | null = null;
  private isSingle = false;

  constructor(table: string) {
    this.table = table;
  }

  select(_columns = "*") {
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push({ type: "eq", col, val });
    return this;
  }

  is(col: string, val: unknown) {
    this.filters.push({ type: "is", col, val });
    return this;
  }

  ilike(col: string, val: string) {
    this.filters.push({ type: "ilike", col, val });
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, ascending: opts?.ascending ?? true });
    return this;
  }

  limit(n: number) {
    this.maxLimit = n;
    return this;
  }

  single() {
    this.isSingle = true;
    return this;
  }

  private async execute(): Promise<{ data: unknown; error: { message: string } | null }> {
    try {
      let rows: Record<string, unknown>[] = [];
      if (this.table === "profiles") {
        rows = (await getProfilesForSchool()) as unknown as Record<string, unknown>[];
      } else if (this.table === "v_pickup_drop") {
        const dateFilter = this.filters.find((f) => f.type === "eq" && f.col === "trip_date")?.val as string | undefined;
        const shiftFilter = this.filters.find((f) => f.type === "eq" && f.col === "shift")?.val as "AM" | "PM" | undefined;
        rows = (await getPickupDropData(dateFilter, shiftFilter)) as unknown as Record<string, unknown>[];
      } else if (this.table === "alerts") {
        rows = (await getAlertsData()) as unknown as Record<string, unknown>[];
      }

      for (const f of this.filters) {
        if (f.type === "eq") {
          rows = rows.filter((r) => r[f.col] === f.val);
        } else if (f.type === "is") {
          rows = rows.filter((r) => r[f.col] === f.val);
        } else if (f.type === "ilike") {
          const pattern = String(f.val).replace(/%/g, "").toLowerCase();
          rows = rows.filter((r) => String(r[f.col] ?? "").toLowerCase().includes(pattern));
        }
      }

      if (this.orders.length > 0) {
        rows = [...rows].sort((a, b) => {
          for (const ord of this.orders) {
            const av = a[ord.col];
            const bv = b[ord.col];
            if (av === bv) continue;
            if (av == null) return 1;
            if (bv == null) return -1;
            const cmp = av < bv ? -1 : 1;
            return ord.ascending ? cmp : -cmp;
          }
          return 0;
        });
      }

      if (this.maxLimit !== null) {
        rows = rows.slice(0, this.maxLimit);
      }

      if (this.isSingle) {
        return { data: rows[0] ?? null, error: null };
      }

      return { data: rows, error: null };
    } catch (err) {
      return { data: null, error: { message: err instanceof Error ? err.message : "Query error" } };
    }
  }

  async then<TResult1 = { data: unknown; error: { message: string } | null }>(
    onfulfilled?: ((value: { data: unknown; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null
  ) {
    return Promise.resolve((await this.execute())).then(onfulfilled);
  }
}

/** Server-side client acting as the signed-in user (falls back to local DB in dev mode). */
export async function supabaseServer() {
  const store = await cookies();

  if (isLocalDevMode()) {
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    const payload = token ? await verifySessionToken(token) : null;
    return {
      auth: {
        getUser: async () => ({
          data: {
            user: payload
              ? { id: payload.sub, email: payload.email }
              : null,
          },
          error: null,
        }),
      },
      from: (table: string) => new LocalQueryBuilder(table),
    } as unknown as ReturnType<typeof createServerClient>;
  }

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list: { name: string; value: string; options?: CookieOptions }[]) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            /* read-only in server components */
          }
        },
      },
    }
  );
}

/** Current user's profile, or null. */
export async function currentProfile() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    const payload = await verifySessionToken(token);
    if (payload) {
      const user = await findSessionAccount(payload.sub, payload.schoolId);
      if (user && user.active) {
        return {
          id: user.id,
          full_name: user.fullName,
          role: user.role,
          school_id: user.schoolId,
        };
      }
    }
  }

  if (usesPostgresAccounts() || isLocalDevMode()) {
    return null;
  }

  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return null;
  const { data } = await db.from("profiles").select("id, full_name, role, school_id").eq("id", user.id).single();
  if (!data || !isRole((data as { role?: unknown }).role)) return null;
  return data as { id: string; full_name: string; role: Role; school_id: string } | null;
}
