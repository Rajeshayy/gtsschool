const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const cache = new Map();
let state;
let revision = 1;
let unavailable = false;
const adapter = {
  readPortalDatabase: async () => {
    if (unavailable) throw new Error("Supabase unavailable");
    return { document: structuredClone(state), revision };
  },
  savePortalDatabase: async (document, expected) => {
    if (expected !== revision) throw new Error("Database changed; retry the request");
    state = structuredClone(document);
    revision++;
  },
};
function load(filename) {
  filename = path.resolve(filename);
  if (filename.endsWith("portal-database.ts")) return adapter;
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} };
  cache.set(filename, module);
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const resolve = name => {
    if (name === "server-only") return {};
    if (name === "node:fs" || name === "node:fs/promises") throw new Error("Runtime attempted filesystem access");
    if (name.startsWith(".") || name.startsWith("@/")) {
      const base = name.startsWith("@/") ? path.join(root, name.slice(2)) : path.resolve(path.dirname(filename), name);
      return load(fs.existsSync(base + ".ts") ? base + ".ts" : path.join(base, "index.ts"));
    }
    return require(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename })(resolve, module, module.exports);
  return module.exports;
}
async function main() {
  const { createDefaultTransportData } = load(path.join(root, "lib/db/seed.ts"));
  state = createDefaultTransportData();
  const db = load(path.join(root, "lib/db/index.ts"));
  const before = (await db.readDb()).students.length;
  await db.mutateDb(document => { document.notifications = []; });
  assert.equal(revision, 2);
  assert.equal((await db.readDb()).students.length, before);
  const concurrent = await Promise.allSettled([
    db.mutateDb(document => { document.notifications = []; }),
    db.mutateDb(document => { document.notifications = []; }),
  ]);
  assert.equal(concurrent.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(concurrent.filter(result => result.status === "rejected").length, 1);
  const savedRevision = revision;
  await assert.rejects(db.mutateDb(() => { throw new Error("Invalid mutation"); }), /Invalid mutation/);
  assert.equal(revision, savedRevision);
  unavailable = true;
  await assert.rejects(db.readDb(), /Supabase unavailable/);
  await assert.rejects(db.mutateDb(() => null), /Supabase unavailable/);
  console.log("Supabase repository checks passed: read, write, conflict detection, failed mutation, and no file fallback.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
