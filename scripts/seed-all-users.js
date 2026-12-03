const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const DATA_DIR = path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "premia.json");
const SCHOOL_ID = "00000000-0000-0000-0000-00000000a001";

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

const DEFAULT_ACCOUNTS = [
  {
    "role": "admin",
    "email": "admin@premia.edu.in",
    "password": "AdminPassword123!",
    "fullName": "Premia Admin",
    "id": "11111111-0000-0000-0000-000000000001"
  },
  {
    "role": "transport_admin",
    "email": "transport@premia.edu.in",
    "password": "TransportPassword123!",
    "fullName": "Premia Transport Admin",
    "id": "11111111-0000-0000-0000-000000000005"
  },
];

function seed() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  let db = { users: [], alerts: [], pickupDrop: [] };
  if (fs.existsSync(DB_FILE)) {
    try {
      db = JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
      if (!Array.isArray(db.users)) db.users = [];
    } catch {
      db = { users: [], alerts: [], pickupDrop: [] };
    }
  }

  const now = new Date().toISOString();

  for (const acc of DEFAULT_ACCOUNTS) {
    const idx = db.users.findIndex(
      (u) => u.email.toLowerCase() === acc.email.toLowerCase()
    );
    const passwordHash = hashPassword(acc.password);

    if (idx !== -1) {
      db.users[idx] = {
        ...db.users[idx],
        fullName: acc.fullName,
        passwordHash,
        role: acc.role,
        active: true,
        phone: acc.phone,
        vehicleId: acc.vehicleId || db.users[idx].vehicleId,
        updatedAt: now,
      };
      console.log(`Updated user: ${acc.email} (${acc.role})`);
    } else {
      db.users.push({
        id: acc.id,
        fullName: acc.fullName,
        email: acc.email.toLowerCase(),
        passwordHash,
        role: acc.role,
        schoolId: SCHOOL_ID,
        phone: acc.phone,
        vehicleId: acc.vehicleId,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
      console.log(`Created user: ${acc.email} (${acc.role})`);
    }
  }

  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf-8");
  console.log(`Database saved to: ${DB_FILE}`);
  console.log("-----------------------------------------------------------------");
  console.log("Available Test Accounts:");
  for (const acc of DEFAULT_ACCOUNTS) {
    console.log(`  ${acc.role.padEnd(16)}: ${acc.email.padEnd(26)} / ${acc.password}`);
  }
  console.log("-----------------------------------------------------------------");
}

seed();
