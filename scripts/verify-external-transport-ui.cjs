const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { chromium } = require('C:/Users/ravindra/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
function load(file, imports={}) { const exports={}; const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText; vm.runInNewContext(code,{exports,require:n=>imports[n]||require(n),crypto:require('node:crypto').webcrypto,process,TextEncoder,TextDecoder,btoa,atob,Uint8Array});return exports; }
(async()=>{
 const types=load('lib/db/types.ts'); const token=load('lib/auth/token.ts',{'../db/types':types});
 const db=JSON.parse(fs.readFileSync('data/premia.json','utf8'));
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try {
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  async function signIn(role) {const user=db.users.find(u=>u.role===role&&u.active);assert(user,`Missing ${role} test account`); const value=await token.createSessionToken({sub:user.id,email:user.email,role:user.role,fullName:user.fullName,schoolId:user.schoolId});await context.clearCookies();await context.addCookies([{name:token.SESSION_COOKIE_NAME,value,url:'http://127.0.0.1:3000'}]);}
  const page=await context.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await signIn('transport_supervisor');
  await page.goto('http://127.0.0.1:3000/external-transport',{waitUntil:'networkidle'});
  await page.getByRole('heading',{name:'Transport Supervisor dashboard',exact:true}).waitFor();
  const nav=page.getByRole('navigation',{name:'Transport Supervisor'});
  for (const label of ['Bus Allocation','Route Monitoring','Bus Operations']) {
    await nav.getByRole('link',{name:label,exact:true}).click();
    await page.getByRole('heading',{name:label,exact:true}).waitFor();
    assert.equal(await page.getByRole('main').locator('h1').count(),1);
    assert.equal(await nav.getByRole('link',{name:label,exact:true}).getAttribute('aria-current'),'page');
  }
  const responsePromise=page.waitForResponse(r=>r.url().endsWith('/api/external-transport/students'));
  await nav.getByRole('link',{name:'Student Directory',exact:true}).click();
  const data=await (await responsePromise).json();assert(Array.isArray(data.students));
  for(const student of data.students)assert.deepEqual(Object.keys(student).sort(),['cls','name','route']);
  await page.getByRole('heading',{name:'Student Directory',exact:true}).waitFor();
  assert.equal(await page.locator('thead th').allTextContents().then(x=>x.join('|')),'Student Name|Class|Route');
  await page.getByRole('searchbox').fill('NO_MATCH_TEST_7351');await page.getByText('No students found.',{exact:true}).waitFor();await page.getByRole('searchbox').fill('');
  await page.route('**/api/external-transport/students',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({success:true,students:[...data.students,{name:'Newly Added Transport Student',cls:'8 A',route:'Test Route'}]})}));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByRole('rowheader',{name:'Newly Added Transport Student',exact:true}).waitFor();
  await page.unroute('**/api/external-transport/students');
  fs.mkdirSync('artifacts',{recursive:true}); await page.screenshot({path:'artifacts/external-transport-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Menu',exact:true}).click();assert(await nav.isVisible());await page.getByRole('button',{name:'Close menu'}).click();await nav.waitFor({state:'hidden'});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Mobile page overflow');await page.screenshot({path:'artifacts/external-transport-mobile.png',fullPage:true});
  await signIn('transport_admin');await page.setViewportSize({width:1440,height:1000});await page.goto('http://127.0.0.1:3000/transport/external-users',{waitUntil:'networkidle'});
  const input=page.getByLabel('Password *',{exact:true});await input.fill('BrowserTestPassword123!');assert.equal(await input.getAttribute('type'),'password');
  await page.getByRole('button',{name:'Show password',exact:true}).click();assert.equal(await input.getAttribute('type'),'text');assert.equal(await input.inputValue(),'BrowserTestPassword123!');
  await page.getByRole('button',{name:'Hide password',exact:true}).click();assert.equal(await input.getAttribute('type'),'password');assert.equal(await input.getAttribute('minlength'),'12');
  let submitted;await page.route('**/api/transport/external-users',async route=>{if(route.request().method()==='POST'){submitted=route.request().postData();await route.fulfill({status:201,json:{success:true,user:{id:'ui-test',fullName:'UI test',email:'ui-test@example.com',active:true}}});}else await route.continue();});
  await page.getByLabel('Full name *',{exact:true}).fill('UI test');await page.getByLabel('Login email *',{exact:true}).fill('ui-test@example.com');await page.getByLabel('Mobile number *',{exact:true}).fill('9876543210');
  await page.getByLabel('Qualification *',{exact:true}).fill('Graduate');
  await page.getByLabel('Residential address *',{exact:true}).fill('Test residential address');
  await page.getByLabel('ID proof type *',{exact:true}).selectOption('Passport');
  await page.getByLabel('ID proof number *',{exact:true}).fill('TEST-123');
  await page.getByLabel('ID proof *',{exact:true}).setInputFiles({name:'identity.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 Test document')});
  await page.screenshot({path:'artifacts/external-access-person-form.png',fullPage:true});
  await page.getByRole('button',{name:'Create restricted login',exact:true}).click();await page.getByRole('status').waitFor();assert(submitted.includes('BrowserTestPassword123!'));assert(submitted.includes('identity.pdf'));assert(submitted.includes('9876543210'));assert.equal(await input.inputValue(),'');assert.equal(await input.getAttribute('type'),'password');
  await page.goto('http://127.0.0.1:3000/transport/students',{waitUntil:'networkidle'});
  await page.getByRole('button',{name:'+ Add Student',exact:true}).click();
  const modal=page.locator('.modal');await modal.waitFor();
  await modal.locator('.admin-field').filter({hasText:'Student Name *'}).locator('input').fill('UI Added Student');
  await modal.locator('.admin-field').filter({hasText:'Parent Name *'}).locator('input').fill('Private Test Parent');
  await modal.locator('.admin-field').filter({hasText:'Parent Phone *'}).locator('input').fill('9876543210');
  let addedStudent;
  await page.route('**/api/transport/students',async route=>{if(route.request().method()==='POST'){addedStudent=route.request().postDataJSON();await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({success:true})});}else await route.continue();});
  await modal.getByRole('button',{name:'Add Student',exact:true}).click();await page.getByText('Student added. Active students are also visible in the Transport Supervisor’s Student Directory.',{exact:true}).waitFor();assert.equal(addedStudent.name,'UI Added Student');
  assert.deepEqual(errors,[]);console.log('PASS: desktop/mobile dashboard, limited data fields, search, sidebar, password visibility and unchanged credential submission, automatic directory refresh, and transport student creation (writes mocked)');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
