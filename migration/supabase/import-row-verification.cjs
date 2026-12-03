"use strict";

const { createHash } = require("node:crypto");

function canonicalSerialize(value) {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalSerialize).join(",") + "]";
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonicalSerialize(value[key])).join(",") + "}";
  }
  throw Error("Import checksum contains an unsupported value.");
}

const checksum = value => createHash("sha256").update(canonicalSerialize(value)).digest("hex");
function changedPaths(actual, expected, prefix) {
  if (canonicalSerialize(actual) === canonicalSerialize(expected)) return [];
  if (actual && expected && typeof actual === "object" && typeof expected === "object" &&
      Array.isArray(actual) === Array.isArray(expected)) {
    return [...new Set([...Object.keys(actual), ...Object.keys(expected)])].sort().flatMap(key => {
      const next = prefix + "[" + JSON.stringify(key) + "]";
      if (!Object.hasOwn(actual, key) || !Object.hasOwn(expected, key)) return [next];
      return changedPaths(actual[key], expected[key], next);
    });
  }
  return [prefix];
}
const identifier = name => {
  if (!/^[a-z][a-z0-9_]*$/.test(name)) throw Error("Invalid import identifier.");
  return '"' + name + '"';
};

function conflict(row, key, fields, reason) {
  const error = Error("Import conflict in transport." + row.target + " at " + canonicalSerialize(key) +
    ". Fields: " + fields.join(", ") + ". " + reason);
  error.code = "IMPORT_CONFLICT";
  error.conflict = { table: "transport." + row.target, recordId: key, fields, reason };
  return error;
}

async function tableColumns(client, target) {
  const result = await client.query(
    "select a.attname as name, a.attgenerated as generated, pg_get_expr(d.adbin,d.adrelid) as expression " +
    "from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace " +
    "left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum " +
    "where n.nspname='transport' and c.relname=$1 and a.attnum>0 and not a.attisdropped order by a.attnum", [target],
  );
  if (!result.rows.length) throw Error("Import target table is missing.");
  return result.rows;
}

/** Normalize both sides through PostgreSQL's column types, including defaults and generated fields.
 * Exact per-field JSONB equality guards checksums against JavaScript numeric precision loss.
 * Row values and password-like content are never put in conflict diagnostics.
 */
async function verifyStoredRow(client, row, key, columns) {
  const table = "transport." + identifier(row.target);
  const names = new Set(columns.map(column => column.name));
  if (Object.keys(row.columns).some(name => !names.has(name))) throw Error("Mapped import column is missing.");
  const base = columns.filter(column => !column.generated).map(column => {
    const expression = Object.hasOwn(row.columns, column.name) || !column.expression
      ? "source." + identifier(column.name) : column.expression;
    return expression + " as " + identifier(column.name);
  });
  const generated = columns.filter(column => column.generated)
    .map(column => column.expression + " as " + identifier(column.name));
  const fields = columns.map(column => {
    const name = identifier(column.name);
    return "case when to_jsonb(actual." + name + ") is distinct from to_jsonb(expected." + name +
      ") then '" + column.name + "' end";
  });
  const keyNames = Object.keys(key);
  const result = await client.query(
    "with source as (select * from jsonb_populate_record(null::" + table + ", $1::jsonb)), " +
    "base as (select " + base.join(",") + " from source), " +
    "expected as (select base.*" + (generated.length ? "," + generated.join(",") : "") + " from base) " +
    "select to_jsonb(actual) as actual_values,to_jsonb(expected) as expected_values," +
    "array_remove(array[" + fields.join(",") + "],null) as differences from " + table + " actual cross join expected " +
    "where " + keyNames.map((name, index) => "actual." + identifier(name) + "=$" + (index + 2)).join(" and ") +
    " for update of actual",
    [JSON.stringify(row.columns), ...Object.values(key)],
  );
  if (result.rows.length !== 1) throw conflict(row, key, keyNames, "Approved row is missing or its identity changed.");
  const { actual_values: actual, expected_values: expected, differences } = result.rows[0];
  const actualChecksum = checksum(actual);
  const expectedChecksum = checksum(expected);
  if (differences.length || actualChecksum !== expectedChecksum) {
    const fields = differences.flatMap(field => [field, ...changedPaths(actual[field], expected[field], field)]);
    throw conflict(row, key, fields.length ? [...new Set(fields)] : ["_content_checksum"], "Stored content differs from the approved snapshot.");
  }
  return { actualChecksum, expectedChecksum };
}

async function rejectUnledgeredRow(client, row, key, columns) {
  const table = "transport." + identifier(row.target);
  const found = await client.query("select 1 from " + table + " where " +
    Object.keys(key).map((name, index) => identifier(name) + "=$" + (index + 1)).join(" and "),
    Object.values(key));
  if (found.rows.length) {
    await verifyStoredRow(client, row, key, columns);
    throw conflict(row, key, ["_ledger.missing"], "An existing row has no approved import ledger entry.");
  }
  const indexes = await client.query(
    "select pg_get_expr(i.indpred,i.indrelid) as predicate, " +
    "array(select pg_get_indexdef(i.indexrelid,k,true) from generate_series(1,i.indnkeyatts) k order by k) as expressions " +
    "from pg_index i where i.indrelid=$1::regclass and i.indisunique", ["transport." + row.target],
  );
  for (const index of indexes.rows) {
    const projection = index.expressions.map((expression, i) => expression + " as k" + i).join(",");
    const predicate = index.predicate ? " where " + index.predicate : "";
    const comparison = index.expressions.map((_, i) => "existing.k" + i + "=proposed.k" + i).join(" and ");
    const collision = await client.query(
      "with expected as (select * from jsonb_populate_record(null::" + table + ",$1::jsonb)) " +
      "select 1 from (select " + projection + " from " + table + predicate + ") existing " +
      "cross join (select " + projection + " from expected" + predicate + ") proposed where " + comparison + " limit 1",
      [JSON.stringify(row.columns)],
    );
    if (collision.rows.length) {
      const fields = columns.filter(column => index.expressions.some(expression =>
        new RegExp("\\b" + column.name + "\\b").test(expression))).map(column => column.name);
      throw conflict(row, key, fields, "An unledgered row already owns these unique field values.");
    }
  }
  throw conflict(row, key, Object.keys(key), "An unledgered identity or constraint conflict requires review.");
}

module.exports = { canonicalSerialize, checksum, identifier, conflict, tableColumns, verifyStoredRow, rejectUnledgeredRow };
