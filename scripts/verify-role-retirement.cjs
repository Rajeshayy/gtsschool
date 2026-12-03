const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code, {exports, require: name => imports[name] || require(name), crypto: require('node:crypto').webcrypto, process, TextEncoder, TextDecoder, btoa, atob, Uint8Array});
  return exports;
}
(async () => {
  const roles = load('lib/db/types.ts');
  const token = load('lib/auth/token.ts', {'../db/types': roles});
  const payload = {sub: 'test', email: 'test@example.com', role: 'admin', fullName: 'Test', schoolId: 'school'};
  for (const role of ['admin','transport_admin','transport_supervisor','ops','driver','parent']) {
    const signed = await token.createSessionToken({...payload, role});
    assert.equal((await token.verifySessionToken(signed)).role, role);
  }
  for (const department of ['hr', 'finance']) {
    const retiredRole = `${department}_admin`;
  await assert.rejects(() => token.createSessionToken({...payload, role: retiredRole}));
  // Simulate an unexpired, correctly signed session issued before retirement.
  const crypto = require('node:crypto');
  const header = Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
  const body = Buffer.from(JSON.stringify({...payload, role: retiredRole, exp: Math.floor(Date.now()/1000)+3600})).toString('base64url');
  const signature = crypto.createHmac('sha256', process.env.SESSION_SECRET || 'premia-academy-local-dev-secret-2026-do-not-use-in-prod').update(`${header}.${body}`).digest('base64url');
  assert.equal(await token.verifySessionToken(`${header}.${body}.${signature}`), null);
  }
  const {NextResponse} = require('next/server');
  const vehicleRepairs = load('lib/transport/vehicle-repairs.ts');
  const {middleware} = load('middleware.ts', {
    '@/lib/auth/token': token,
    '@/lib/transport/repair-complaints': load('lib/transport/repair-complaints.ts'),
    '@/lib/transport/vehicle-repairs': vehicleRepairs,
    '@/lib/transport/supervisor-navigation': load('lib/transport/supervisor-navigation.ts', {'./vehicle-repairs':vehicleRepairs}),
    '@/lib/transport/live-tracking': load('lib/transport/live-tracking.ts'),
    '@/lib/transport/workspace-access': load('lib/transport/workspace-access.ts'),
  });
  for (const path of ['/hr','/hr/dashboard','/hr/teachers','/hr/settings','/api/hr','/api/hr/dashboard','/api/hr/students','/finance','/finance/dashboard','/finance/settings','/api/finance','/api/finance/payments','/api/finance/settings']) {
    assert.equal((await middleware({nextUrl:{pathname:path}})).status, 404, path);
  }
  assert(!fs.readFileSync('components/admin/AdminSidebar.tsx','utf8').includes('/hr'));
  assert(!fs.readFileSync('app/admin/dashboard/page.tsx','utf8').includes('href="/hr'));
  for (const department of ['hr', 'finance']) {
    assert(!fs.readFileSync('components/admin/AdminSidebar.tsx','utf8').includes(`/${department}`));
    assert(!fs.readFileSync('app/admin/dashboard/page.tsx','utf8').includes(`href="/${department}`));
    assert(!JSON.parse(fs.readFileSync('data/premia.json','utf8')).users.some(u => u.role === `${department}_admin`));
  }
  console.log('PASS: active roles, retired token rejection, blocked HR and Finance routes, navigation, and account removal');
})().catch(error => {console.error(error); process.exitCode=1;});
