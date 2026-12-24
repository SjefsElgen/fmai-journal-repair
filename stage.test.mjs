import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readFileSync,mkdtempSync,cpSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {stageRelease,startServer} from './repair/server.mjs';

const rootDir=process.env.PACKAGES;
const v8='2.14.3-1.fmai.8',v9='2.14.3-1.fmai.9';
const base=v=>join(rootDir,'fmai-z2m-journal-'+v);
const payload=()=>({target:v9,previous:readFileSync(base(v8)+'.tar.gz','base64'),candidate:readFileSync(base(v9)+'.tar.gz','base64')});
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'journal-stage-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const src=join(root,'fmai_z2m_journal');
 cpSync(base(v8),src,{recursive:true});
 const j={slug:'local_fmai_z2m_journal',repository:'local',version:v8,version_latest:v8,state:'started',watchdog:true,boot:'auto',auto_update:false};
 const s={slug:'45df7312_zigbee2mqtt',version:'2.14.3-1',state:'stopped',boot:'manual',auto_update:false,watchdog:false};
 const calls=[];
 const api=async(path,verb='GET')=>{
  if(path==='/addons/'+j.slug+'/info'&&verb==='GET')return {...j};
  if(path==='/addons/'+s.slug+'/info'&&verb==='GET')return {...s};
  assert.deepEqual([path,verb],['/store/reload','POST']);
  calls.push(path);
  j.version_latest=JSON.parse(readFileSync(join(src,'config.json'))).version;
 };
 return {root,src,api,j,s,calls,free:()=>3000000000n};
}
for(const installed of [false,true])test('stage and revert, activated='+installed,t=>run(t,installed));
async function run(t,installed){
 const f=fixture(t),a=payload(),staged=await stageRelease(a,f);
 assert.equal(staged.installed,v8);assert.equal(staged.activated,false);assert.equal(f.j.version_latest,v9);
 assert.deepEqual(readFileSync(join(staged.backup,'patch-native.mjs')),readFileSync(join(base(v8),'patch-native.mjs')));
 assert.equal(readFileSync(join(staged.backup,'../rollback.tar.gz'),'base64'),a.previous);
 if(installed)f.j.version=v9;
 const back=await stageRelease({...a,target:v8},f);
 assert.equal(back.target,v8);assert.equal(f.j.version_latest,v8);
 assert.deepEqual(f.calls,['/store/reload','/store/reload']);
 assert.equal(f.j.state,'started');assert.equal(f.s.state,'stopped');
}
for(const [name,change] of Object.entries({
 corrupt:(f,a)=>a.candidate='bad',wrongRollback:(f,a)=>a.previous=a.candidate,
 wrongVersion:f=>f.j.version_latest=v9,auto:f=>f.j.auto_update=true,
 owner:f=>f.s.state='started',space:f=>f.free=()=>0n,
 drift:f=>writeFileSync(join(f.src,'config.json'),'{}'),
 symlink:f=>symlinkSync('/dev/null',join(f.src,'extra')),
 race:f=>{let n=0;const read=f.api;f.api=(...args)=>{if(++n===3)f.j.watchdog=false;return read(...args)}}
}))test('refuses '+name,async t=>{
 const f=fixture(t),a=payload();change(f,a);
 await assert.rejects(stageRelease(a,f));assert.equal(f.calls.length,0);
 assert.deepEqual(readFileSync(join(f.src,'patch-native.mjs')),readFileSync(join(base(v8),'patch-native.mjs')));
});
test('ambiguous reload does not retry',async t=>{
 const f=fixture(t),read=f.api;
 f.api=async(...args)=>{await read(...args);if(args[1]==='POST')throw Error('timeout');return read(...args)};
 await assert.rejects(stageRelease(payload(),f),/timeout/);
 assert.equal(f.calls.length,1);assert.equal(f.j.version,v8);
});
test('ingress requires nonce and accepts one request',async t=>{
 const f=fixture(t),server=startServer({...f,port:0,trustedProxy:'127.0.0.1'});
 t.after(()=>server.close());await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port+'/';
 const html=await (await fetch(url)).text(),nonce=html.match(/'X-Repair-Nonce':'([^']+)'/)[1];
 const post=key=>fetch(url+'stage',{method:'POST',headers:{'X-Repair-Nonce':key},body:JSON.stringify(payload())});
 assert.equal((await post('bad')).status,409);assert.equal((await post(nonce)).status,202);
 assert.equal((await post(nonce)).status,409);
 assert.equal((await (await fetch(url+'status')).json()).state,'staged');
});

test('manual stop drains ingress and exits successfully',async t=>{
 const {spawn}=await import('node:child_process');
 const {once}=await import('node:events');
 const child=spawn(process.execPath,['repair/server.mjs'],{env:{},stdio:['ignore','pipe','inherit']});
 t.after(()=>{if(child.exitCode===null&&!child.signalCode)child.kill()});
 const exit=once(child,'exit');
 const [ready]=await once(child.stdout,'data');
 assert.match(String(ready),/FMAI_JOURNAL_REPAIR_READY/);
 child.kill('SIGTERM');
 assert.deepEqual(await exit,[0,null]);
});
