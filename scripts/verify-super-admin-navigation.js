const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { chromium } = require('C:/Users/ravindra/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
function load(file, imports={}) { const exports={}; const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText; vm.runInNewContext(code,{exports,require:n=>imports[n]||require(n),crypto:require('node:crypto').webcrypto,process,TextEncoder,TextDecoder,btoa,atob,Uint8Array});return exports; }
(async()=>{
 const types=load('lib/db/types.ts'); const token=load('lib/auth/token.ts',{'../db/types':types});
 const supervisorNav=load('lib/transport/supervisor-navigation.ts',{'./vehicle-repairs':load('lib/transport/vehicle-repairs.ts')});
 const {TRANSPORT_NAV_ITEMS:items}=load('lib/transport/navigation.ts',{'./supervisor-navigation':supervisorNav});
 const db=JSON.parse(fs.readFileSync('data/premia.json','utf8'));const user=db.users.find(u=>u.role==='admin'&&u.active);assert(user);
 const value=await token.createSessionToken({sub:user.id,email:user.email,role:user.role,fullName:user.fullName,schoolId:user.schoolId});
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try {
  const context=await browser.newContext({viewport:{width:1440,height:1000}});await context.addCookies([{name:token.SESSION_COOKIE_NAME,value,url:'http://127.0.0.1:3000'}]);
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:3000/admin/dashboard',{waitUntil:'networkidle'});
  const section=page.locator('section[aria-labelledby="transport-features-title"]');await section.waitFor();
  await page.getByRole('button',{name:/TRANSPORT DEPARTMENT/}).click();
  for(const item of items){assert(await section.locator(`a[href="${item.href}"]`).count(),item.href);assert(await page.locator(`aside a[href="${item.href}"]`).count(),item.href);}
  assert(!(await page.locator('aside').innerText()).includes('HR DEPARTMENT'));assert(!(await page.locator('aside').innerText()).includes('FINANCE DEPARTMENT'));
  fs.mkdirSync('artifacts',{recursive:true});await page.screenshot({path:'artifacts/super-admin-transport.png',fullPage:true});
  console.log(`PASS: Super Admin dashboard and sidebar expose all ${items.length} transport features`);
  for(const item of items){const response=await page.goto(`http://127.0.0.1:3000${item.href}`,{waitUntil:'networkidle'});assert.equal(response.status(),200,item.href);assert(new URL(page.url()).pathname===item.href,item.href);assert(await (item.href===supervisorNav.SUPERVISOR_HOME ? page.getByRole('navigation',{name:'Transport Supervisor'}) : page.locator('aside[aria-label="Super Admin Portal Navigation"]')).count(),item.href);console.log(`PASS: Super Admin page ${item.href}`);}
  for(const endpoint of ['dashboard','buses','drivers','routes','students','trips','schedule','alerts','notifications','reports','settings','external-users']){const response=await context.request.get(`http://127.0.0.1:3000/api/transport/${endpoint}`);assert.equal(response.status(),200,endpoint);}
  assert.equal((await context.request.get('http://127.0.0.1:3000/api/tracking/buses')).status(),200);
  for(const path of ['/admin/users','/admin/students','/admin/drivers','/admin/vehicles','/admin/routes','/admin/trips','/admin/tracking','/admin/reports','/admin/notifications','/admin/settings']){const res=await page.goto(`http://127.0.0.1:3000${path}`,{waitUntil:'networkidle'});assert.equal(res.status(),200,path);}
  const operator=db.users.find(u=>u.role==='transport_admin'&&u.active);assert(operator);const operatorToken=await token.createSessionToken({sub:operator.id,email:operator.email,role:operator.role,fullName:operator.fullName,schoolId:operator.schoolId});await context.clearCookies();await context.addCookies([{name:token.SESSION_COOKIE_NAME,value:operatorToken,url:'http://127.0.0.1:3000'}]);
  for(const item of items){const res=await page.goto(`http://127.0.0.1:3000${item.href}`,{waitUntil:'networkidle'});assert.equal(res.status(),200,item.href);assert.equal(new URL(page.url()).pathname,item.href);}
  for(const path of ['/hr','/finance','/api/hr/dashboard','/api/finance/dashboard'])assert.equal((await context.request.get(`http://127.0.0.1:3000${path}`)).status(),404);
  console.log('PASS: Super Admin and Transport Admin management pages; retired URLs return 404');
  assert.deepEqual(errors,[]);console.log('PASS: all transport read APIs and tracking authorize Super Admin; no browser errors');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
