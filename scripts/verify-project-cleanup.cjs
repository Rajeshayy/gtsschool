const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, imports={}) {
 const exports={}; const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{exports,require:n=>imports[n]||require(n),process,structuredClone,Buffer,Map,Date});return exports;
}
const types=load('lib/db/types.ts');
const constants=load('lib/db/constants.ts');
const seed=load('lib/db/seed.ts',{'../auth/password':{hashPassword:()=> 'fixture-hash'},'./constants':constants});
const original=JSON.parse(fs.readFileSync('data/premia.json','utf8'));
let raw=JSON.stringify({...original,unsupportedRetiredCollection:[{id:'old'}]});let writes=0;const tmp=new Map();
const mockedFs={existsSync:()=>true,readFileSync:()=>raw,mkdirSync:()=>{},writeFileSync:(file,data)=>{writes++;tmp.set(file,data);},renameSync:file=>{raw=tmp.get(file);}};
const db=load('lib/db/index.ts',{'./types':types,'./seed':seed,'./constants':constants,'node:fs':mockedFs});
const migrated=db.readDb();assert(!('unsupportedRetiredCollection' in migrated));assert.equal(writes,1);
assert.equal(migrated.users[0].passwordHash,original.users[0].passwordHash);assert.equal(migrated.students.length,original.students.length);
const writesBefore=writes;raw='{broken json';assert.throws(()=>db.readDb());assert.equal(raw,'{broken json');assert.equal(writes,writesBefore,'Corrupt database must never be replaced with empty defaults');
raw=JSON.stringify({...original,users:[]});assert.throws(()=>db.readDb());assert.equal(writes,writesBefore);
const attendance=load('lib/transport/attendance.ts');const record=original.attendance.find(a=>a.personType==='student');assert(record);
const history=attendance.attendanceHistory(original,'student',record.personId,record.date,record.date);assert.equal(history.days[0].status,record.status);
for(const folder of ['app/hr','app/finance','app/api/hr','app/api/finance','components/hr','components/finance','lib/hr','lib/finance'])assert(!fs.existsSync(folder),folder);
console.log('PASS: retired modules absent; supported-schema migration preserves data; corrupt/empty databases never overwrite records; student transport attendance preserved');
