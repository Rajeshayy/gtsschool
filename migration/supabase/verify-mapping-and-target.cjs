"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const tls = require("node:tls");
const { Duplex } = require("node:stream");
const { X509Certificate, createHash } = require("node:crypto");
const { fieldsFor, projectFields, specification } = require("./field-map.cjs");
const { approveStagingTarget } = require("./staging-target.cjs");

async function test() {
  for (const category of Object.keys(specification)) assert(fieldsFor(category).length);
  const trip = { id:"test",date:"2026-01-15",shift:"AM",routeId:"r",vehicleId:"b",
    scheduledStartTime:"08:00",expectedArrivalTime:"09:00",actualArrivalTime:"09:30",
    startedAt:"2026-01-15T02:30:00Z",endedAt:"2026-01-15T04:00:00Z",log:{} };
  const projected = projectFields("trips",trip);
  assert.deepEqual(projected.issues, []);
  assert.equal(projected.values.actual_arrival_time,"09:30");
  assert(!Object.hasOwn(projected.values,"log"));
  assert(projectFields("trips",{...trip,actualArrivalTime:"30:30"}).issues.includes("INVALID_FIELD:actualArrivalTime"));
  assert(projectFields("trips",{...trip,date:"2026-02-31"}).issues.includes("INVALID_FIELD:date"));
  assert(projectFields("trips",{...trip, vehicleId:null}).issues.includes("MISSING_FIELD:vehicleId"));
  assert(projectFields("trips",{...trip,startedAt:"2026-01-15T02:30:00"}).issues.includes("INVALID_FIELD:startedAt"));
  const log = projectFields("trips.log",{status:"boarded",boardAt:"08:00",otp:"0000"},{ serviceDate:"2026-01-15" });
  assert.deepEqual(log,{values:{status:"boarded",boarded_at:"2026-01-15T08:00:00+05:30"},issues:[]});
  assert(projectFields("trips.log",{status:"boarded",boardAt:"08:00"}).issues.includes("MISSING_SERVICE_DATE:boardAt"));
  assert(projectFields("routes",{geometry:[{lat:300,lng:5},{lat:10,lng:10}]}).issues.includes("INVALID_FIELD:geometry"));
  const account = { id:"test",schoolId:"s",email:"qa@example.invalid",fullName:"QA",role:"driver",
    active:true,passwordHash:"a".repeat(32)+":"+"b".repeat(128) };
  const user = projectFields("users",account);
  assert.deepEqual(user.issues, []);
  assert(!JSON.stringify(user.values).includes(account.passwordHash));
  assert(projectFields("users",{...account,passwordHash:account.passwordHash+":garbage"}).issues.includes("INVALID_FIELD:passwordHash"));
  assert(projectFields("users",{...account,unexpectedSecret:"omitted"}).issues.includes("UNMAPPED_SOURCE_FIELDS"));
  assert.equal(projectFields("students",{id:"s",schoolId:"school",name:"QA",active:true,studentCode:"0001"}).values.admission_number,"0001");

  const directory = path.resolve(process.argv[2]);
  const ca = fs.readFileSync(path.join(directory,"qa-ca.pem"),"utf8");
  const cert = fs.readFileSync(path.join(directory,"qa-peer.pem"),"utf8");
  const key = fs.readFileSync(path.join(directory,"qa-peer-key.pem"),"utf8");
  const ref = "qa".repeat(10);
  const host = "db." + ref + ".supabase.co";
  const entry = { projectRef:ref, purpose:"isolated-staging", host, port:5432,database:"postgres",
    username:"premia_staging_qa", caSha256:createHash("sha256").update(new X509Certificate(ca).raw).digest("hex") };
  const connectionString = "postgresql://premia_staging_qa:synthetic@" + host + ":5432/postgres?sslmode=verify-full";
  const input = { projectRef:ref, connectionString, ca, approvalNonce:"a".repeat(64) };
  assert.throws(() => approveStagingTarget(input), /rejected/);
  const validated = approveStagingTarget(input,[entry]);
  for (const altered of [
    connectionString.replace(host,"localhost"),
    connectionString.replace(host,host+".example.invalid"),
    connectionString.replace(host,"db."+"x".repeat(20)+".supabase.co"),
    connectionString.replace(host,"aws-0-us-east-1.pooler.supabase.com"),
    connectionString.replace(":5432",":6543"),
    connectionString.replace("verify-full","require"),
    connectionString+"&sslmode=disable",
    connectionString+"&hostaddr=127.0.0.1",
    connectionString.replace("/postgres?", "/another?"),
    connectionString.replace("premia_staging_qa","postgres"),
  ]) assert.throws(() => approveStagingTarget({...input,connectionString:altered},[entry]),/rejected/);
  assert.throws(() => approveStagingTarget(input,[{...entry,caSha256:"b".repeat(64)}]),/rejected/);
  assert.throws(() => approveStagingTarget(input,[entry,entry]),/rejected/);
  assert.throws(() => approveStagingTarget({...input,ca:ca+cert},[entry]),/rejected/);
  assert.throws(() => validated.requireVerifiedPeer({authorized:true,servername:host}), /rejected/);

  // In-memory TLS wire handshake. This bypasses the local OS HTTPS
  // inspection proxy without relaxing certificate or hostname verification.
  const secureContext = tls.createSecureContext({ key, cert: cert + ca });
  function wire(options) {
    return new Promise((resolve,reject) => {
      const pair = [];
      for (let i=0; i<2; i++) pair.push(new Duplex({
        read() {},
        write(chunk,encoding,done) { pair[1-i].push(chunk); done(); },
        final(done) { pair[1-i].push(null); done(); },
      }));
      const server = new tls.TLSSocket(pair[0], { isServer:true,secureContext });
      server.on("error", () => {});
      const socket = tls.connect({ socket:pair[1], ...options }, () => {
        try { validated.requireVerifiedPeer(socket); resolve(); } catch (error) { reject(error); }
        finally { socket.destroy(); server.destroy(); }
      });
      socket.once("error",error => { server.destroy(); reject(error); });
    });
  }
  await wire(validated.connect.ssl);
  await assert.rejects(wire({...validated.connect.ssl, servername:"invalid.example"}));
  await assert.rejects(wire({...validated.connect.ssl, ca:[]}));
  console.log(JSON.stringify({ fieldMapping:"passed", sourceValidation:"passed", targetAllowlist:"passed",
    tlsInMemory:{ approvedCertificate:"passed", wrongHostnameRejected:true, untrustedCaRejected:true },
    hostedConnections:0 },null,2));
}
test().catch(error => { console.error(error.message); process.exitCode=1; });
