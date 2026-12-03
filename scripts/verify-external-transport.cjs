const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { NextRequest } = require('next/server');
function load(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true}}).outputText;
  vm.runInNewContext(code, {exports, require: name => imports[name] || require(name), crypto: require('node:crypto').webcrypto, process, TextEncoder, TextDecoder, btoa, atob, Uint8Array, Buffer, URL, Map, File, FormData});
  return exports;
}
(async () => {
  const types = load('lib/db/types.ts');
  const token = load('lib/auth/token.ts', {'../db/types': types});
  const legacyUser = { id: 'legacy', role: 'external_transport', schoolId: 'school-a', active: true };
  let storedDb = JSON.stringify({ users: [legacyUser] });
  const dbModule = load('lib/db/index.ts', {
    './types': types,
    './seed': { createDefaultTransportData: users => ({ users }) },
    './constants': {},
    'node:fs': {
      existsSync: () => true,
      readFileSync: () => storedDb,
      writeFileSync: (_file, text) => { storedDb = text; },
      renameSync: () => {},
    },
  });
  assert.equal(dbModule.readDb().users[0].role, 'transport_supervisor');
  assert.deepEqual(JSON.parse(storedDb).users[0], { ...legacyUser, role: 'transport_supervisor' });
  const legacyToken = load('lib/auth/token.ts', {'../db/types': {...types, isRole: role => role === 'external_transport'}});
  const signedLegacySession = await legacyToken.createSessionToken({ sub: legacyUser.id, role: legacyUser.role, schoolId: legacyUser.schoolId });
  assert.equal((await token.verifySessionToken(signedLegacySession)).role, 'transport_supervisor');
  const password = load('lib/auth/password.ts');
  const db = {repairComplaints: [], vehicleRepairs: [], users: [
    {id:'manager', email:'manager@example.com', role:'transport_admin', schoolId:'school-a', active:true},
    {id:'parent', email:'parent@example.com', role:'parent', schoolId:'school-a', active:true},
    {id:'other', email:'other@example.com', role:'transport_supervisor', schoolId:'school-b', active:true}
  ], students: [
    {schoolId:'school-a', active:true, name:'Student A', cls:'5 A', routeId:'r1', parentName:'SECRET PARENT', parentPhone:'SECRET PHONE', address:'SECRET ADDRESS', rfid:'SECRET RFID'},
    {schoolId:'school-b', active:true, name:'OTHER SCHOOL', cls:'6', routeId:'r2'},
    {schoolId:'school-a', active:false, name:'INACTIVE', cls:'7', routeId:'r1'}
  ], routes:[{id:'r1', schoolId:'school-a', name:'Route One', driverPhone:'SECRET PHONE'},{id:'r2', schoolId:'school-b', name:'Other Route'}]};
  const dbTools = {readDb:()=>db, mutateDb: fn=>fn(db), getUserById:id=>db.users.find(u=>u.id===id), todayIST:load('lib/db/constants.ts').todayIST};
  const cors = {withCors: res=>res};
  const repairTypes = load('lib/transport/repair-complaints.ts');
  const vehicleRepairTypes = load('lib/transport/vehicle-repairs.ts');
  const liveTracking = load('lib/transport/live-tracking.ts');
  const workspaceAccess = {'@/lib/transport/workspace-access':load('lib/transport/workspace-access.ts')};
  const session = load('lib/auth/session.ts', {'../db': dbTools, './token':token, './cors':cors, '../transport/repair-complaints':repairTypes, '../transport/vehicle-repairs':vehicleRepairTypes, '../transport/live-tracking':liveTracking});
  const externalTypes = load('lib/external-transport.ts');
  const documentTypes = load('lib/driver-documents.ts');
  const storedFiles = new Map();
  const privateFs = { mkdir: async()=>{}, writeFile: async(path,bytes)=>{storedFiles.set(path,bytes);}, unlink: async(path)=>{storedFiles.delete(path);}, readFile: async(path)=>{if(!storedFiles.has(path))throw Error('Missing file');return storedFiles.get(path);} };
  const management = load('app/api/transport/external-users/route.ts', {'@/lib/auth/session':session,'@/lib/db':dbTools,'@/lib/auth/password':password,'@/lib/external-transport':externalTypes,'@/lib/driver-documents':documentTypes,'node:fs/promises':privateFs});
  const directory = load('app/api/external-transport/students/route.ts', {'@/lib/auth/session':session,'@/lib/db':dbTools,...workspaceAccess});
  async function request(path, user, method='GET', body) {
    const signed = user ? await token.createSessionToken({sub:user.id, role:user.role, schoolId:user.schoolId, email:'test@example.com',fullName:'Test'}) : null;
    return new NextRequest(`http://localhost:3000${path}`, {method,headers:{...(signed ? {cookie:`${token.SESSION_COOKIE_NAME}=${signed}`} : {}), ...(body instanceof FormData ? {} : {'Content-Type':'application/json'})},...(body ? {body:body instanceof FormData ? body : JSON.stringify(body)} : {})});
  }
  const endpoint='/api/transport/external-users';
  const manager=db.users[0], parent=db.users[1];
  assert.equal((await management.POST(await request(endpoint,parent,'POST',{}))).status,403);
  assert.equal((await management.GET(await request(endpoint,null))).status,401);
  const credentials={fullName:'External Person',email:'external@example.com',password:'StrongPassword123!',role:'admin',schoolId:'school-b',active:false};
  const created=await management.POST(await request(endpoint,manager,'POST',credentials));
  assert.equal(created.status,201);
  assert(!JSON.stringify(await created.json()).includes('password'));
  const external=db.users.find(u=>u.email===credentials.email);
  assert.equal(external.role,'transport_supervisor'); assert.equal(external.schoolId,'school-a'); assert.equal(external.active,true);
  assert(password.verifyPassword(credentials.password,external.passwordHash));
  assert.notEqual(external.passwordHash,credentials.password);
  assert.equal((await management.POST(await request(endpoint,manager,'POST',credentials))).status,409);
  assert.equal((await management.POST(await request(endpoint,manager,'POST',{...credentials,email:'short@example.com',password:'short'}))).status,400);
  const listed=await (await management.GET(await request(endpoint,manager))).json();
  assert.deepEqual(listed.users.map(u=>u.email),[credentials.email]);
  const viewPath='/api/external-transport/students';
  const view=await directory.GET(await request(viewPath,external));
  assert.equal(view.status,200); assert.match(view.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await view.json(),{success:true,students:[{name:'Student A',cls:'5 A',route:'Route One'}]});
  assert.equal((await directory.GET(await request(viewPath,parent))).status,403);
  assert.equal((await management.GET(await request(endpoint,external))).status,401);
  assert.equal((await management.PATCH(await request(endpoint,manager,'PATCH',{id:'other',active:false}))).status,404);
  const supervisorNav = load('lib/transport/supervisor-navigation.ts', {'./vehicle-repairs':vehicleRepairTypes});
  const {middleware}=load('middleware.ts', {'@/lib/auth/token':token, '@/lib/transport/repair-complaints':repairTypes, '@/lib/transport/vehicle-repairs':vehicleRepairTypes, '@/lib/transport/supervisor-navigation':supervisorNav, '@/lib/transport/live-tracking':liveTracking,...workspaceAccess});
  for (const path of ['/api/students','/api/transport/students','/api/transport/routes','/api/people','/api/portal','/api/ai','/api/notifications','/api/users','/api/student-routes',endpoint]) {
    assert.equal((await middleware(await request(path,external))).status,403,path);
    assert.equal(await session.getSessionUserFromRequest(await request(path,external)),null,path);
  }
  for (const method of ['POST','PATCH','DELETE']) assert.equal((await middleware(await request(viewPath,external,method))).status,403);
  for (const path of ['/admin/dashboard','/transport/dashboard','/driver/dashboard','/parent/dashboard','/']) {
    const response=await middleware(await request(path,external));
    assert.equal(response.status,307); assert.equal(new URL(response.headers.get('location')).pathname,'/external-transport');
  }
  for (const [path,method] of [[viewPath,'GET'],['/external-transport','GET'],['/api/auth/me','GET'],['/api/auth/logout','POST'],['/api/auth/login','POST']]) {
    assert.equal((await middleware(await request(path,external,method))).status,200,path);
  }
  for (const item of supervisorNav.SUPERVISOR_NAV) {
    assert.equal((await middleware(await request(item.href,external))).status,200,item.href);
    assert.equal((await middleware(await request(item.href,manager))).status,200,item.href);
    assert.equal((await middleware(await request(item.href,parent))).status,307,item.href);
  }
  assert.equal((await middleware(await request('/external-transport/unknown',external))).status,307);
  await management.PATCH(await request(endpoint,manager,'PATCH',{id:external.id,active:false}));
  assert.equal((await directory.GET(await request(viewPath,external))).status,401);
  const login=load('app/api/auth/login/route.ts', {'@/lib/db':{...dbTools,getUserByEmail:email=>db.users.find(u=>u.email===email)},'@/lib/auth/password':password,'@/lib/auth/token':token,'@/lib/auth/cors':cors});
  assert.equal((await login.POST(await request('/api/auth/login',null,'POST',credentials))).status,403);
  await management.PATCH(await request(endpoint,manager,'PATCH',{id:external.id,active:true}));
  const loginResponse=await login.POST(await request('/api/auth/login',null,'POST',credentials));
  assert.equal(loginResponse.status,200); assert.equal((await loginResponse.json()).redirectTo,'/external-transport');
  function upload(overrides={}) {
    const form = new FormData();
    for (const [key,value] of Object.entries({...credentials,email:'documents@example.com',phone:'+91 9876543210',qualification:'Graduate',address:'Test address',idType:'Passport',idNumber:'TEST-ID',...overrides})) form.append(key,value);
    form.append('identity',new File(['%PDF-1.7 test fixture'],'identity.pdf',{type:'application/pdf'}));
    return form;
  }
  assert.equal((await management.POST(await request(endpoint,manager,'POST',upload({phone:'invalid'})))).status,400);
  const noFile=upload();noFile.delete('identity');assert.equal((await management.POST(await request(endpoint,manager,'POST',noFile))).status,400);
  const badFile=upload();badFile.set('identity',new File(['<script>bad</script>'],'fake.pdf',{type:'application/pdf'}));assert.equal((await management.POST(await request(endpoint,manager,'POST',badFile))).status,400);
  assert.equal(storedFiles.size,0);
  const legacyMultipart = upload({email:'legacy-multipart@example.com'});
  legacyMultipart.append('qualification', new File(['%PDF-1.7 qualification'],'qualification.pdf',{type:'application/pdf'}));
  legacyMultipart.append('address', new File(['%PDF-1.7 address'],'address.pdf',{type:'application/pdf'}));
  const legacyCreated = await management.POST(await request(endpoint,manager,'POST',legacyMultipart));
  assert.equal(legacyCreated.status,201,await legacyCreated.text());
  assert.equal(storedFiles.size,3);
  storedFiles.clear();
  const formPayload = upload({email:'Documents@Example.com', dateOfBirth:'1990-01-01'});
  formPayload.set('document_identity',formPayload.get('identity'));
  formPayload.delete('identity');
  formPayload.set('document_qualification',new File(['%PDF-1.7 qualification'],'qualification.pdf'));
  formPayload.set('document_address',new File(['%PDF-1.7 address'],'address.pdf'));
  formPayload.set('document_verification',new File([], ''));
  const createdPerson = await management.POST(await request(endpoint,manager,'POST',formPayload));
  assert.equal(createdPerson.status,201);
  const {user: createdAccount} = await createdPerson.json();
  assert.equal(createdAccount.email,'documents@example.com');
  assert.equal(createdAccount.phone,'+91 9876543210');
  assert.equal(createdAccount.profile.qualification,'Graduate');
  assert.equal(createdAccount.profile.address,'Test address');
  assert.equal(createdAccount.profile.documents.length,3);
  assert.equal(createdAccount.passwordHash,undefined);
  const listedAccounts = await (await management.GET(await request(endpoint,manager))).json();
  assert.deepEqual(listedAccounts.users.find(user=>user.id===createdAccount.id),createdAccount);
  const multipartLogin = await login.POST(await request('/api/auth/login',null,'POST',{email:createdAccount.email,password:credentials.password}));
  assert.equal(multipartLogin.status,200);
  assert.equal((await multipartLogin.json()).redirectTo,'/external-transport');
  assert.equal(storedFiles.size,3);
  const person=db.users.find(u=>u.id===createdAccount.id);
  assert.equal((await management.POST(await request(endpoint,manager,'POST',formPayload))).status,409);
  assert.equal(storedFiles.size,3,'Duplicate account must clean up its files');
  const downloads=load('app/api/transport/external-users/[id]/documents/route.ts',{'@/lib/auth/session':session,'@/lib/db':dbTools,'node:fs/promises':privateFs});
  const downloadPath=`${endpoint}/${person.id}/documents?document=${person.externalProfile.documents[0].id}`;
  const params={params:Promise.resolve({id:person.id})};
  const download=await downloads.GET(await request(downloadPath,manager),params);assert.equal(download.status,200);assert.match(download.headers.get('cache-control'),/no-store/);assert.equal(await download.text(),'%PDF-1.7 test fixture');
  assert.equal((await downloads.GET(await request(downloadPath,external),params)).status,401);
  assert.equal((await downloads.GET(await request(downloadPath,{...manager,id:'other'}),params)).status,401);
  db.users.push({id:'other-manager',role:'transport_admin',email:'other-manager@example.com',schoolId:'school-b',active:true});
  assert.equal((await downloads.GET(await request(downloadPath,db.users.at(-1)),params)).status,404);
  const superAdmin={id:'super-admin',role:'admin',schoolId:'school-a',email:'admin@example.com',active:true};db.users.push(superAdmin);
  assert.equal((await management.POST(await request(endpoint,superAdmin,'POST',{...credentials,email:'super-admin-created@example.com'}))).status,201);
  assert.equal((await management.GET(await request(endpoint,superAdmin))).status,200);
  assert.equal((await management.PATCH(await request(endpoint,superAdmin,'PATCH',{id:person.id,active:false}))).status,200);
  assert.equal(person.active,false);
  assert.equal((await downloads.GET(await request(downloadPath,superAdmin),params)).status,200);
  const pickup=load('lib/transport/student-pickup.ts');
  const sharedStudents=load('app/api/students/route.ts',{'@/lib/auth/session':session,'@/lib/auth/cors':cors,'@/lib/db':{...dbTools,pushActivity:()=>{},PREMIA_SCHOOL_ID:'wrong-default-school'},'@/lib/transport/student-pickup':pickup});
  const transportStudents=load('app/api/transport/students/route.ts',{'@/lib/auth/session':session,'@/lib/auth/cors':cors,'@/lib/db':dbTools,'@/lib/transport/helpers':{TRANSPORT_ALLOWED_ROLES:['admin','transport_admin']},'@/lib/transport/student-pickup':pickup,'@/app/api/students/route':sharedStudents});
  db.routes[0].stops=[{name:'Test stop'}];
  const studentPayload={name:'New Transport Student',cls:'8 A',parentName:'PRIVATE PARENT',parentPhone:'9999999999',routeId:'r1',pickupLocation:'Test stop'};
  const added=await transportStudents.POST(await request('/api/transport/students',manager,'POST',studentPayload));assert.equal(added.status,201);
  const newStudent=(await added.json()).student;assert.equal(newStudent.schoolId,manager.schoolId);
  const refreshed=await (await directory.GET(await request(viewPath,external))).json();
  assert.deepEqual(refreshed.students.find(s=>s.name===studentPayload.name),{name:studentPayload.name,cls:studentPayload.cls,route:'Route One'});
  assert(!JSON.stringify(refreshed).includes('PRIVATE PARENT'));assert(!JSON.stringify(refreshed).includes('9999999999'));
  assert.equal((await transportStudents.POST(await request('/api/transport/students',external,'POST',studentPayload))).status,401);
  assert.equal((await transportStudents.POST(await request('/api/transport/students',manager,'POST',{...studentPayload,routeId:'r2'}))).status,400);
  assert.equal((await transportStudents.POST(await request('/api/transport/students',manager,'POST',{...studentPayload,name:'Inactive Transport Student',active:false}))).status,201);
  assert(!(await (await directory.GET(await request(viewPath,external))).json()).students.some(s=>s.name==='Inactive Transport Student'));
  const register=load('app/api/auth/register/route.ts', {'@/lib/db':{...dbTools,getUserByEmail:()=>null,createUser:()=>{throw Error('Public external registration must be rejected');}},'@/lib/auth/password':password,'@/lib/auth/cors':cors});
  assert.equal((await register.POST(await request('/api/auth/register',null,'POST',{...credentials,role:'transport_supervisor'}))).status,400);
  const repairs = load('app/api/repair-complaints/route.ts', {
    '@/lib/auth/session': session, '@/lib/db': dbTools, '@/lib/transport/repair-complaints': repairTypes, ...workspaceAccess,
  });
  const repairPath = repairTypes.REPAIR_COMPLAINTS_API;
  const driver = {id:'driver', role:'driver', schoolId:'school-a', fullName:'Test Driver', active:true};
  const otherDriver = {...driver, id:'other-driver'};
  const otherSchool = db.users.find(user => user.id === 'other');
  db.users.push(driver, otherDriver);
  const input = {vehicle:' fleet 07 ', description:'Brake pedal feels soft', status:'Resolved', schoolId:'school-b'};
  assert.equal((await repairs.POST(await request(repairPath, parent, 'POST', input))).status, 403);
  assert.equal((await repairs.POST(await request(repairPath, driver, 'POST', {...input, description:' '}))).status, 400);
  const submitted = await repairs.POST(await request(repairPath, driver, 'POST', input));
  assert.equal(submitted.status, 201);
  const {complaint} = await submitted.json();
  assert.equal(complaint.status, 'Open');
  assert.equal(complaint.vehicle, 'FLEET 07');
  assert.equal(complaint.driverName, driver.fullName);
  assert.equal(complaint.driverUserId, undefined);
  for (const user of [external, manager, superAdmin, driver]) {
    const response = await repairs.GET(await request(repairPath, user));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).complaints[0].id, complaint.id);
  }
  for (const user of [otherDriver, otherSchool]) {
    assert.equal((await (await repairs.GET(await request(repairPath, user))).json()).complaints.length, 0);
  }
  assert.equal((await repairs.GET(await request(repairPath, parent))).status, 403);
  const update = {id:complaint.id, revision:0, status:'In Progress', note:'Workshop inspection scheduled'};
  assert.equal((await repairs.PATCH(await request(repairPath, driver, 'PATCH', update))).status, 403);
  assert.equal((await repairs.PATCH(await request(repairPath, otherSchool, 'PATCH', update))).status, 404);
  assert.equal((await middleware(await request(repairPath, external))).status, 200);
  assert.equal((await middleware(await request(repairPath, external, 'PATCH', update))).status, 200);
  assert.equal((await middleware(await request(repairPath, external, 'POST', input))).status, 403);
  external.fullName = 'Test Supervisor';
  assert.equal((await repairs.PATCH(await request(repairPath, external, 'PATCH', update))).status, 200);
  assert.equal((await repairs.PATCH(await request(repairPath, manager, 'PATCH', update))).status, 409);
  assert.equal((await repairs.PATCH(await request(repairPath, superAdmin, 'PATCH', {...update, revision:1, status:'Resolved'}))).status, 200);
  const tracked = (await (await repairs.GET(await request(repairPath, driver))).json()).complaints[0];
  assert.equal(tracked.status, 'Resolved');
  assert.equal(tracked.updates.length, 2);
  assert.equal(tracked.updates[0].updatedBy, external.fullName);
  assert.equal(tracked.updates[0].note, update.note);
  assert(Number.isFinite(Date.parse(tracked.updates[0].updatedAt)));
  console.log('PASS: repair complaint submission, role and school visibility, update permissions, stale update protection, and status history');
  const vehicleRepairs = load('app/api/vehicle-repairs/route.ts', {
    '@/lib/auth/session':session, '@/lib/db':dbTools, '@/lib/driver-documents':documentTypes,
    '@/lib/transport/vehicle-repairs':vehicleRepairTypes,
    ...workspaceAccess,
    'node:fs/promises': {
      ...privateFs,
      open: async file => ({writeFile: async bytes => storedFiles.set(file, bytes), close: async () => {}}),
    },
  });
  const vehicleRepairPath = vehicleRepairTypes.VEHICLE_REPAIRS_API;
  const repairForm = new FormData();
  repairForm.set('busName', ' Fleet 07 ');
  repairForm.set('busNumber', 'TS 07 1234');
  repairForm.set('driverName', 'Test Driver');
  repairForm.append('parts', 'Brakes');
  repairForm.append('parts', 'Suspension');
  repairForm.append('parts', 'Battery');
  repairForm.set('batteryNumber', 'BAT-072');
  repairForm.set('notes', 'Test charging voltage after replacement.');
  const billText = '%PDF-1.4 signed repair bill';
  repairForm.append('bills', new File([billText], 'workshop.pdf', {type:'application/pdf'}));
  assert.equal((await vehicleRepairs.POST(await request(vehicleRepairPath, driver, 'POST', repairForm))).status,403);
  assert.equal((await vehicleRepairs.GET(await request(vehicleRepairPath, parent))).status,403);
  assert.equal((await vehicleRepairs.GET(await request(vehicleRepairPath, null))).status,401);
  assert.equal((await middleware(await request(vehicleRepairTypes.SUPERVISOR_VEHICLE_REPAIR_PAGE, external))).status,200);
  assert.equal((await middleware(await request(vehicleRepairPath, external, 'POST', repairForm))).status,200);
  const createdRepair = await vehicleRepairs.POST(await request(vehicleRepairPath, external, 'POST', repairForm));
  assert.equal(createdRepair.status,201);
  const {repair} = await createdRepair.json();
  assert.equal(repair.busName,'Fleet 07');
  assert.equal(repair.busNumber,'TS 07 1234');
  assert.deepEqual(repair.parts,['Brakes','Suspension','Battery']);
  assert.equal(repair.batteryNumber,'BAT-072');
  assert.equal(repair.notes,'Test charging voltage after replacement.');
  assert.equal(repair.schoolId,undefined);
  const billUrl = `${vehicleRepairPath}?bill=${repair.bills[0].id}`;
  for (const user of [external, manager, superAdmin]) {
    const response = await vehicleRepairs.GET(await request(billUrl, user));
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'application/pdf');
    assert.match(response.headers.get('content-disposition'),/^attachment/);
    assert.equal(await response.text(),billText);
  }
  assert.equal((await vehicleRepairs.GET(await request(billUrl, driver))).status,403);
  assert.equal((await vehicleRepairs.GET(await request(billUrl, otherSchool))).status,404);
  assert.equal((await (await vehicleRepairs.GET(await request(vehicleRepairPath, otherSchool))).json()).repairs.length,0);
  repairForm.set('bills', new File(['wrong contents'], 'fake.pdf', {type:'application/pdf'}));
  assert.equal((await vehicleRepairs.POST(await request(vehicleRepairPath, manager, 'POST', repairForm))).status,400);
  repairForm.delete('bills');
  repairForm.set('parts','Invalid part');
  assert.equal((await vehicleRepairs.POST(await request(vehicleRepairPath, manager, 'POST', repairForm))).status,400);
  repairForm.set('parts','Brakes');
  const withoutBattery = await vehicleRepairs.POST(await request(vehicleRepairPath, superAdmin, 'POST', repairForm));
  assert.equal(withoutBattery.status,201);
  assert.equal((await withoutBattery.json()).repair.batteryNumber,undefined);
  repairForm.delete('busNumber');
  assert.equal((await vehicleRepairs.POST(await request(vehicleRepairPath, manager, 'POST', repairForm))).status,400);
  const legacyRepair = { id:'legacy-repair', vehicle:'Old fleet record', driverName:'Test Driver',
    parts:['Battery and electrical'], bills:[], createdAt:'2026-11-01T12:00:00Z', createdBy:'Test Supervisor' };
  db.vehicleRepairs.push({ ...legacyRepair, schoolId:'school-a' });
  const listedRepairs = await (await vehicleRepairs.GET(await request(vehicleRepairPath, manager))).json();
  assert.deepEqual(listedRepairs.repairs.find(item => item.id === legacyRepair.id), legacyRepair);
  console.log('PASS: vehicle repair creation, selected parts, bill validation and downloads, role permissions, and school isolation');
  const trackingPath = liveTracking.FLEET_TRACKING_API;
  const locationPath = '/api/tracking/location';
  db.vehicles = [
    {id:'bus-1', schoolId:'school-a', busNumber:'Bus 01', regNo:'TEST-01', driverId:'driver-record', routeId:'r1'},
    {id:'bus-2', schoolId:'school-a', busNumber:'Bus 02', regNo:'TEST-02'},
    {id:'bus-3', schoolId:'school-b', busNumber:'Bus 03', regNo:'TEST-03'},
  ];
  db.drivers = [{id:'driver-record', schoolId:'school-a', userId:driver.id, name:'Test Driver', phone:'PRIVATE'}];
  db.trips = [];
  db.telemetry = [];
  db.school = {thresholds:{overspeedKmh:40}};
  db.routes[0].stops = [{id:'stop', name:'Main gate', lat:17.37, lng:78.41, time:'07:10'}];
  const trackingDb = {...dbTools, isTripActiveNow:()=>false, resolveVehicleStatus:()=>'Active', pushActivity:()=>{}, pushNotification:()=>{}};
  const trackingImports = {'@/lib/auth/session':session, '@/lib/auth/cors':cors, '@/lib/db':trackingDb, '@/lib/transport/live-tracking':liveTracking,...workspaceAccess};
  const feed = load('app/api/tracking/buses/route.ts',trackingImports);
  const location = load('app/api/tracking/location/route.ts',trackingImports);
  const gps = {vehicleId:'bus-1', lat:17.39, lng:78.42, speed:25, heading:65};
  assert.equal((await middleware(await request(trackingPath,external))).status,200);
  assert.equal((await middleware(await request(locationPath,external,'POST',gps))).status,403);
  assert.equal((await feed.GET(await request(trackingPath,driver))).status,403);
  assert.equal((await location.POST(await request(locationPath,driver,'POST',{...gps,vehicleId:'bus-2'}))).status,403);
  assert.equal((await location.POST(await request(locationPath,manager,'POST',{...gps,vehicleId:'bus-3'}))).status,404);
  assert.equal((await location.POST(await request(locationPath,driver,'POST',{...gps,lat:null}))).status,400);
  assert.equal((await location.POST(await request(locationPath,driver,'POST',gps))).status,201);
  assert.equal((await location.POST(await request(locationPath,driver,'POST',{...gps,lat:17.38,timestamp:new Date(Date.now()-60000).toISOString()}))).status,201);
  const feeds = [];
  for (const user of [external,manager,superAdmin]) {
    const result = await feed.GET(await request(trackingPath,user));
    assert.equal(result.status,200);
    assert.match(result.headers.get('cache-control'),/no-store/);
    feeds.push(await result.json());
  }
  assert.deepEqual(feeds[0],feeds[1]);
  assert.deepEqual(feeds[0],feeds[2]);
  const [trackedBus,waitingBus] = feeds[0].buses;
  assert.equal(feeds[0].buses.length,2);
  assert.equal(trackedBus.hasLiveGps,true);
  assert.equal(trackedBus.lastLocation.lat,gps.lat);
  assert.deepEqual(trackedBus.trail.map(point=>point.lat),[17.38,17.39]);
  assert.equal(trackedBus.stops[0].name,'Main gate');
  assert.equal(trackedBus.driverPhone,undefined);
  assert.equal(waitingBus.lastLocation,null);
  const isolated = await (await feed.GET(await request(trackingPath,otherSchool))).json();
  assert.deepEqual(isolated.buses.map(bus=>bus.id),['bus-3']);
  console.log('PASS: same fleet feed for all three roles, school isolation, assigned-driver GPS ingestion, and actual latest position.');
  const workspaceReaders = [external,manager,superAdmin];
  for (const [endpoint, api] of [[viewPath,directory],[repairPath,repairs],[vehicleRepairPath,vehicleRepairs]]) {
    const snapshots = [];
    for (const user of workspaceReaders) {
      const result = await api.GET(await request(endpoint,user));
      assert.equal(result.status,200,endpoint);
      snapshots.push(await result.json());
    }
    assert.deepEqual(snapshots[0],snapshots[1]);
    assert.deepEqual(snapshots[0],snapshots[2]);
  }
  const foreignDirectory = await (await directory.GET(await request(viewPath,db.users.find(user=>user.id==='other-manager')))).json();
  assert(foreignDirectory.students.every(student=>student.route==='Other Route'));
  const updateFromAdmin = await repairs.PATCH(await request(repairPath,manager,'PATCH',{...update,revision:2,note:'Parts ordered'}));
  assert.equal(updateFromAdmin.status,200);
  const viewFromSupervisor = await (await repairs.GET(await request(repairPath,external))).json();
  assert.equal(viewFromSupervisor.complaints[0].updates.at(-1).note,'Parts ordered');
  console.log('PASS: synchronized scoped directory, complaint history, and repair records for Supervisor, Transport Admin, and Super Admin.');
  console.log('PASS: credential creation and hashing, fixed role/school, validation, school isolation, exact safe response fields, denied APIs/pages/writes, revocation, login redirect, personal profiles, validated private uploads, document authorization, duplicate cleanup, transport student creation and external directory visibility');
})().catch(err=>{console.error(err);process.exitCode=1;});
