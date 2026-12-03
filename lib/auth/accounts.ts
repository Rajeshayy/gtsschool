import "server-only";
import { createUser, getUserByEmail, getUserById, listUsers, readDb } from "@/lib/db";
import { randomUUID } from "node:crypto";
import { isRole, type Role, type UserRecord } from "@/lib/db/types";
import { queryRuntimeAccount } from "@/lib/supabase/runtime-postgres";
import { hashPassword, verifyPassword } from "./password";

type Account = Omit<UserRecord, "passwordHash">;
type LoginAccount = Account & { passwordHash: string; driverInactive: boolean };
type AccountActor = Pick<Account, "id" | "schoolId" | "email">;
type AccountWriteResult = { user?: Account; ok?: boolean; error?: string; status?: number };
type AccountRow = {
  id: string; school_id: string; full_name: string; email: string; role: string;
  active: boolean; phone: string | null; vehicle_id: string | null;
  created_at: Date | null; updated_at: Date | null; scrypt_hash?: string; driver_inactive?: boolean;
};

export function usesPostgresAccounts() {
  return process.env.PREMIA_ACCOUNT_STORE === "postgres";
}

function profile(row: AccountRow): Account | null {
  if (!isRole(row.role)) return null;
  return {
    id: row.id, schoolId: row.school_id, fullName: row.full_name, email: row.email,
    role: row.role, active: row.active, phone: row.phone, vehicleId: row.vehicle_id,
    createdAt: row.created_at?.toISOString() ?? "", updatedAt: row.updated_at?.toISOString() ?? "",
  };
}

export async function findLoginAccount(email: string): Promise<LoginAccount | null> {
  if (!usesPostgresAccounts()) {
    const user = (await getUserByEmail(email));
    if (!user) return null;
    const driver = user.active && user.role === "driver" ? (await readDb()).drivers.find(
      item => item.userId === user.id || item.email?.toLowerCase() === user.email.toLowerCase(),
    ) : undefined;
    return { ...user, driverInactive: driver?.active === false || driver?.availabilityStatus === "Inactive" };
  }
  const { rows: [row] } = await queryRuntimeAccount<AccountRow>("login", [email]);
  const account = row && profile(row);
  if (!account) return null;
  return { ...account, passwordHash: row.scrypt_hash ?? "", driverInactive: row.driver_inactive === true };
}

export async function findSessionAccount(id: string, schoolId: string): Promise<Account | null> {
  if (!usesPostgresAccounts()) return (await getUserById(id));
  if (!id || !schoolId) return null;
  const { rows: [row] } = await queryRuntimeAccount<AccountRow>("session", [id, schoolId]);
  return row ? profile(row) : null;
}

export async function registerAccount(input: { fullName: string; email: string; password: string; role: Role }): Promise<Account | null> {
  const { fullName, email, password, role } = input;
  if (!usesPostgresAccounts()) {
    if ((await getUserByEmail(email))) return null;
    return (await createUser({ fullName, email, passwordHash: hashPassword(password), role }));
  }
  try {
    const { rows: [row] } = await queryRuntimeAccount<AccountRow>("register",
      [randomUUID(), fullName, email, role, hashPassword(password), randomUUID(), randomUUID()]);
    if (!row) throw new Error("Registration returned no account.");
    const account = profile(row);
    if (!account) throw new Error("Registration returned an invalid account role.");
    return account;
  } catch (error) {
    const databaseError = error as { code?: string; constraint?: string };
    if (databaseError.code === "23505" &&
        (databaseError.constraint === "app_users_runtime_login_email" || databaseError.constraint === "app_user_email_unique")) return null;
    throw error;
  }
}

export async function createManagedAccount(
  actor: Pick<Account, "id" | "schoolId">,
  input: { fullName: string; email: string; password: string; role: Role; phone: string | null; vehicleId: string | null; active?: boolean },
): Promise<Account | null> {
  const { fullName, email, password, role, phone, vehicleId, active = true } = input;
  if (!usesPostgresAccounts()) {
    if ((await getUserByEmail(email))) return null;
    return (await createUser({ fullName, email, passwordHash: hashPassword(password), role, phone, vehicleId, active }));
  }
  try {
    const { rows: [row] } = await queryRuntimeAccount<AccountRow>("adminCreate",
      [actor.id, actor.schoolId, randomUUID(), fullName, email, role, hashPassword(password),
        phone, vehicleId, active, randomUUID(), randomUUID()]);
    const account = row && profile(row);
    if (!account) throw new Error("Managed account creation returned no valid account.");
    return account;
  } catch (error) {
    const databaseError = error as { code?: string; constraint?: string };
    if (databaseError.code === "23505" &&
        (databaseError.constraint === "app_users_runtime_login_email" || databaseError.constraint === "app_user_email_unique")) return null;
    throw error;
  }
}

export async function listManagedAccounts(actor: Pick<Account, "id" | "schoolId">, targetId: string | null = null): Promise<Account[]> {
  if (!usesPostgresAccounts()) {
    return (await listUsers()).filter(user => targetId === null || user.id === targetId);
  }
  const result = await queryRuntimeAccount<AccountRow>("accounts", [actor.id, actor.schoolId, targetId]);
  return result.rows.flatMap(row => {
    const account = profile(row);
    return account ? [account] : [];
  });
}

export async function writeManagedAccount(
  actor: Pick<Account, "id" | "schoolId">, targetId: string,
  operation: "update" | "delete" | "profile" | "password", input: Record<string, unknown>,
): Promise<AccountWriteResult> {
  if (!usesPostgresAccounts()) throw new Error("PostgreSQL account writes require the selected account backend.");
  const values: Record<string, unknown> = {};
  for (const field of ["fullName", "email", "role", "phone", "vehicleId", "active", "expectedUpdatedAt"]) {
    if (input[field] !== undefined) values[field] = input[field];
  }
  for (const field of ["fullName", "email"]) {
    if (typeof values[field] !== "string") delete values[field];
  }
  if (typeof input.password === "string" && input.password.length > 0) {
    if (input.password.length < 6) return { error: "New password must be at least 6 characters.", status: 400 };
    values.passwordHash = hashPassword(input.password);
  }
  if (operation === "password") {
    if (typeof input.expectedHash !== "string" || typeof input.newHash !== "string") throw new Error("Password verification is required.");
    values.expectedHash = input.expectedHash;
    values.passwordHash = input.newHash;
  }
  try {
    const { rows: [row] } = await queryRuntimeAccount<{ payload: AccountWriteResult }>("manage",
      [actor.id, actor.schoolId, targetId, operation, JSON.stringify(values), randomUUID()]);
    if (!row) throw new Error("Account transaction returned no result.");
    if (row.payload.user) {
      for (const field of ["createdAt", "updatedAt"] as const) {
        row.payload.user[field] = row.payload.user[field] ? new Date(row.payload.user[field]).toISOString() : "";
      }
    }
    return row.payload;
  } catch (error) {
    const databaseError = error as { code?: string; constraint?: string };
    if (databaseError.code === "23505" &&
        ["app_users_runtime_login_email", "app_user_email_unique"].includes(databaseError.constraint ?? "")) {
      return { error: "Another user already uses this email address.", status: 409 };
    }
    if (databaseError.code === "23503") return { error: "This account is referenced by existing records.", status: 409 };
    throw new Error("The account transaction could not be completed.");
  }
}

export async function changeAccountPassword(actor: AccountActor, currentPassword: string, newPassword: string): Promise<AccountWriteResult> {
  const user = await findLoginAccount(actor.email);
  if (!user || user.id !== actor.id || user.schoolId !== actor.schoolId || !user.active) {
    return { error: "User not found", status: 404 };
  }
  if (!verifyPassword(currentPassword, user.passwordHash)) return { error: "Current password is incorrect.", status: 400 };
  return writeManagedAccount(actor, actor.id, "password", { expectedHash: user.passwordHash, newHash: hashPassword(newPassword) });
}
