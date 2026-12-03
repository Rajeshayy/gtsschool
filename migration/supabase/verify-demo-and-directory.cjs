"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const packageDir = path.resolve(process.argv[2]);
const { PGlite } = require(packageDir);
const { btree_gist } = require(path.join(packageDir,"dist/contrib/btree_gist.cjs"));
const { makePlan,applyApprovedPlan } = require("./demo-import.cjs");
const read = file => fs.readFileSync(path.join(__dirname,file),"utf8");
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function run() {
  const db = new PGlite({ extensions:{ btree_gist } });
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create role authenticator; create schema extensions;");
    const sourceDdl = read("001_staging_schema.sql");
    // Only omit hosted target attestation in this ephemeral, network-free instance.
    const guardStart = sourceDdl.indexOf("do $$");
    const guardEnd = sourceDdl.indexOf("end $$;",guardStart);
    assert(guardStart >= 0 && guardEnd > guardStart);
    await db.exec(sourceDdl.slice(0,guardStart)+sourceDdl.slice(guardEnd+"end $$;".length));
    await db.exec(read("000_inspect_production_catalog.sql"));
    const draft = makePlan();
    const cid = await db.query("select table_name,column_name,is_nullable,column_default,is_generated from information_schema.columns where table_schema='transport'");
    const schema = new Map();
    for (const record of cid.rows) {
      if (!schema.has(record.table_name)) schema.set(record.table_name,new Map());
      schema.get(record.table_name).set(record.column_name,record);
    }
    // Compare the real dry-run projection to the schema without loading it.
    for (const row of draft.rows) {
      const table = schema.get(row.target);
      assert(table,row.sourcePath);
      for (const key of Object.keys(row.columns)) assert(table.has(key),row.sourcePath + "." + key);
      for (const [key,column] of table) {
        if (column.is_nullable === "NO" && !column.column_default && column.is_generated !== "ALWAYS") {
          assert(row.columns[key] != null,row.sourcePath + " is missing required " + key);
        }
      }
    }

    const school = { collection:"school",sourcePath:"school",target:"schools",value:{id:"qa",name:"Test school"},
      disposition:"candidate",context:{},references:[],reasons:new Set() };
    const route = { collection:"routes",sourcePath:"routes[0]",target:"routes",value:{id:"route",schoolId:"qa",routeNo:1,name:"Test route"},
      disposition:"quarantined",context:{},references:[school],reasons:new Set(["DEMO_MARKER"]) };
    const fixture = makePlan({ report:{ inputFiles:[{ file:"data/premia.json",sha256:"a".repeat(64) }] },records:[school,route] });
    const approval = { projectRef:fixture.projectRef, action:"IMPORT DEMO DATA",planSha256:fixture.planSha256,sourceSha256:fixture.sourceSha256 };
    await assert.rejects(applyApprovedPlan(db,fixture,{}),/not been approved/);
    const first = await applyApprovedPlan(db,fixture,approval);
    assert.equal(first.imported,2);
    const second = await applyApprovedPlan(db,fixture,approval);
    assert.equal(second.reused,2);
    assert.equal(second.imported,0);
    const newPlan = makePlan({ report:{inputFiles:[{file:"data/premia.json",sha256:"b".repeat(64)}]},records:[school,route] });
    await assert.rejects(applyApprovedPlan(db,newPlan,{...approval,planSha256:newPlan.planSha256,sourceSha256:newPlan.sourceSha256}),/rolled back/);
    assert.equal((await db.query("select count(*)::int as count from migration_review.migration_runs")).rows[0].count,1);
    const changed = structuredClone(fixture);
    changed.rows[0].columns.name = "Unapproved candidate";
    assert.notEqual(digest({projectRef:changed.projectRef,sourceSha256:changed.sourceSha256,rows:changed.rows,report:changed.report}),fixture.planSha256);
    await assert.rejects(applyApprovedPlan(db,changed,approval),/not been approved/);

    await db.exec(read("004_external_directory_review.sql"));
    await db.exec(
      "insert into transport.schools(id,name) values ('other','Other school');" +
      "insert into transport.app_users(school_id,id,email,full_name,role,active) values " +
      "('qa','supervisor','qa@example.invalid','QA','transport_supervisor',true),('qa','driver','driver@example.invalid','QA','driver',true);" +
      "insert into transport.students(school_id,id,name,class_name,active,details) values " +
      "('qa','sample','Demo','A',true,'{\"dataClassification\":\"demo\"}')," +
      "('qa','inactive','Inactive','A',false,'{}'),('other','cross','Other School','A',true,'{}'),"+
      "('qa','visible','Visible','A',true,'{\"parentPhone\":\"DO NOT RETURN\"}');"
    );
    await db.exec("set role premia_directory_reader");
    assert.deepEqual((await db.query("select * from transport_api.external_student_directory($1)",["supervisor"])).rows,
      [{name:"Visible",cls:"A",route:"Unassigned"}]);
    await assert.rejects(db.query("select * from transport.students"),/permission denied/);
    await assert.rejects(db.query("select * from transport_api.external_student_directory($1)",["driver"]),/Directory access denied/);
    await db.exec("reset role; set role anon;");
    await assert.rejects(db.query("select * from transport_api.external_student_directory($1)",["supervisor"]),/permission denied/);
    console.log(JSON.stringify({ sourceDryRunRowsChecked:draft.rows.length, actualSourceRowsImported:0,
      syntheticImport:{ inserted:first.imported,reused:second.reused,conflictRolledBack:true },
      directory:{ sqlProjection:true,demoExcluded:true,crossSchoolDenied:true,rawTableDenied:true,parentFieldsAbsent:true },
      hostedConnections:0 },null,2));
  } finally { await db.close(); }
}
run().catch(error => { console.error(error.message); process.exitCode=1; });
