// Isolated GUI repair helper. No journal/private-data mount, shell, downloads or enrollment.
import {createServer} from 'node:http';
import {gunzipSync} from 'node:zlib';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync,renameSync,lstatSync,existsSync,statfsSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
export const VERSION='1.0.2';
const ROOT=dirname(fileURLToPath(import.meta.url)),packages=JSON.parse(readFileSync(join(ROOT,'packages.json'))),OWN='local_fmai_z2m_journal',SOURCE='45df7312_zigbee2mqtt',OLD='7cdbb7797c1c7090cfdd85fa75e9fd03b77b958f85fa2110a4991cc3618754d1';
const fail=code=>{throw Object.assign(Error(code),{code})},sha=b=>createHash('sha256').update(b).digest('hex');
export function verifiedFiles(input,allowed=packages){
 if(input.length>524288)fail('PACKAGE_TOO_LARGE');const tar=gunzipSync(input,{maxOutputLength:4194304}),files=new Map();let entries=0;
 for(let at=0;at+512<=tar.length;){const h=tar.subarray(at,at+512);if(h.every(n=>n===0))break;if(++entries>128)fail('PACKAGE_ENTRIES');
  const str=(a,b)=>h.subarray(a,b).toString().replace(/\0.*$/s,'').trim(),raw=str(0,100),prefix=str(345,500),name=(prefix?prefix+'/':'')+raw,path=name.replace(/^\.\//,'').replace(/\/$/,'');
  const sizeText=str(124,136);if(!/^[0-7]+$/.test(sizeText))fail('PACKAGE_HEADER');const size=parseInt(sizeText,8),type=h[156];
  if(path&&(!/^[a-zA-Z0-9_.\/-]+$/.test(path)||path.startsWith('/')||path.split('/').some(p=>p==='..'||p==='.')))fail('PACKAGE_PATH');
  if(![0,48,53].includes(type)||size>1048576||at+512+size>tar.length)fail('PACKAGE_TYPE');
  const checksum=parseInt(str(148,156),8),sum=h.reduce((n,v,i)=>n+(i>=148&&i<156?32:v),0);if(sum!==checksum)fail('PACKAGE_HEADER');
  if(type!==53){if(!path||files.has(path))fail('PACKAGE_DUPLICATE');files.set(path,Buffer.from(tar.subarray(at+512,at+512+size)))}at+=512+Math.ceil(size/512)*512;
 }
 for(const [version,pins] of Object.entries(allowed))if(files.size===Object.keys(pins).length&&Object.entries(pins).every(([p,hash])=>files.has(p)&&sha(files.get(p))===hash))return {version,files};
 fail('UNREVIEWED_PACKAGE');
}
export async function repair(input,{root='/local_apps',api,free=()=>{const s=statfsSync(root,{bigint:true});return s.bavail*s.bsize},stage=()=>{}}={}){
 const {version,files}=verifiedFiles(input);const info=await api('/addons/'+OWN+'/info'),source=await api('/addons/'+SOURCE+'/info');
 if(info.slug!==OWN||!['stopped','error'].includes(info.state))fail('JOURNAL_MUST_BE_STOPPED');
 if(source.slug!==SOURCE||source.version!==version)fail('SOURCE_VERSION_MISMATCH');
 if(!['started','stopped','error'].includes(source.state))fail('SOURCE_STATE_UNCONFIRMED');
 const target=join(root,'fmai_z2m_journal');if(!existsSync(target)||lstatSync(target).isSymbolicLink())fail('EXISTING_LOCAL_APP_NOT_FOUND');
 const old=JSON.parse(readFileSync(join(target,'fmai/package-manifest.json')));if(old.bundle_sha256!==OLD)fail('EXISTING_PACKAGE_CHANGED');
 if(free()<BigInt(512*1024*1024+2*1024*1024*1024))fail('INSUFFICIENT_BUILD_DISK');
 const id=randomUUID(),backup=join(root,'.fmai-repair-backups',id),next=join(root,'.fmai-repair-'+id);mkdirSync(next,{mode:0o700});
 for(const [path,bytes]of files){const dest=join(next,path);mkdirSync(dirname(dest),{recursive:true,mode:0o700});writeFileSync(dest,bytes,{flag:'wx',mode:0o600})}
 // Recheck ownership immediately before atomic source replacement. /data is never mounted.
 const current=await api('/addons/'+OWN+'/info'),prior=await api('/addons/'+SOURCE+'/info');
 if(current.state!==info.state||prior.state!==source.state||prior.version!==version||prior.boot!==source.boot||prior.watchdog!==source.watchdog||JSON.parse(readFileSync(join(target,'fmai/package-manifest.json'))).bundle_sha256!==OLD)fail('OWNER_CHANGED');
 mkdirSync(dirname(backup),{recursive:true,mode:0o700});renameSync(target,backup);renameSync(next,target);stage('Klargjør stoppet journalapp. Zigbee2MQTT fortsetter uendret.');
 // Never retry or roll back an uncertain Supervisor response automatically.
 // Keep the stopped journal parked during source upgrade. Never touch radio policy.
 await api('/addons/'+OWN+'/options','POST',{boot:'manual',watchdog:false,auto_update:false});
 await api('/store/reload','POST',{});
 const targetVersion=JSON.parse(files.get('config.json').toString()).version;
 const operation=info.version===targetVersion?'rebuild':'update';
 await api('/addons/'+OWN+'/'+operation,'POST',{});
 const built=await api('/addons/'+OWN+'/info'),radio=await api('/addons/'+SOURCE+'/info');
 if(built.state==='started')fail('UNEXPECTED_JOURNAL_START');
 if(!['stopped','error'].includes(built.state)||built.version!==targetVersion)fail('JOURNAL_VERSION_UNCONFIRMED');
 if(radio.state!==source.state||radio.version!==source.version||radio.boot!==source.boot||radio.watchdog!==source.watchdog)fail('RADIO_STATE_CHANGED');
 return {ok:true,version,backup,installed:true,prepared:true,journal_started:false,radio_state:radio.state,live_ack_verified:false};
}
export function startServer({api,root='/local_apps',port=8099,trustedProxy='172.30.32.2'}={}){
 let job={state:'idle'},used=false;const nonce=randomUUID();
 const html=`<!doctype html><html lang="nb"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reparer journal</title><style nonce="${nonce}">body{background:#111;color:#eee;color-scheme:dark;font-family:system-ui;margin:16px;line-height:1.5;max-width:640px}input{display:block;max-width:100%;margin:16px 0}button{font-size:17px;padding:14px}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><body><h2>FMAI journal repair ${VERSION}</h2><p>Velg den gjennomgåtte .tgz-kildepakken fra Filer. Ingen terminal eller innliming. Journalappen må være stoppet. Zigbee2MQTT kan fortsette å kjøre. Dette klargjør pakken uten å starte journalen.</p><input type="file" id="file" accept=".tgz"><button id="go">Klargjør journal</button><pre id="status"></pre><script nonce="${nonce}">const s=document.querySelector('#status');document.querySelector('#go').onclick=async()=>{const f=document.querySelector('#file').files[0];if(!f)return;s.textContent='Kontrollerer …';const r=await fetch('repair',{method:'POST',headers:{'X-Repair-Nonce':'${nonce}'},body:f});s.textContent=await r.text()};setInterval(async()=>{try{s.textContent=JSON.stringify(await(await fetch('status')).json(),null,2)}catch{}},3000)</script></body></html>`;
 return createServer({maxHeaderSize:8192,requestTimeout:30000},async(req,res)=>{if(req.method==='GET'&&req.url==='/_health'&&req.socket.remoteAddress==='127.0.0.1'){res.writeHead(200,{'content-type':'text/plain','cache-control':'no-store'});res.end('ok');return}if(req.socket.remoteAddress!==trustedProxy){res.writeHead(403);res.end('Home Assistant ingress required.');return}res.setHeader('content-security-policy',"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'");const path=req.url?.split('?')[0];res.setHeader('cache-control','no-store');
  if(req.method==='GET'&&path?.endsWith('/status')){res.setHeader('content-type','application/json');res.end(JSON.stringify(job));return}
  if(req.method==='GET'){res.setHeader('content-type','text/html; charset=utf-8');res.end(html);return}
  if(req.method!=='POST'||!path?.endsWith('/repair')||req.headers['x-repair-nonce']!==nonce||used){res.writeHead(409);res.end('Avvist eller allerede forsøkt.');return}
  used=true;const chunks=[];let bytes=0;try{for await(const chunk of req){bytes+=chunk.length;if(bytes>524288)fail('PACKAGE_TOO_LARGE');chunks.push(chunk)}used=true;job={state:'running'};res.writeHead(202);res.end('Kontroll startet.');
   repair(Buffer.concat(chunks),{root,api,stage:message=>{job={state:'running',message}}}).then(result=>{job={state:'prepared',...result,message:'Journalpakken er oppdatert. Journalen er ikke startet; Zigbee2MQTT er ikke stoppet. Kontrollert overføring gjenstår.'}}).catch(e=>{job={state:'blocked',code:e.code||'SUPERVISOR_RESULT_UNCERTAIN',message:'Ingen automatisk gjentakelse. Behold eksisterende data.'}});
  }catch(e){res.writeHead(400);res.end(e.code||'UPLOAD_FAILED')}
 }).listen(port,'0.0.0.0',()=>console.log('FMAI_JOURNAL_REPAIR_READY version='+VERSION+' port='+port));
}
if(process.argv[1]===fileURLToPath(import.meta.url))startServer({api:async(path,method='GET',body)=>{if(!/^\/addons\/(?:local_fmai_z2m_journal|45df7312_zigbee2mqtt)\/(?:info|rebuild|update|options)$/.test(path)&&path!=='/store/reload')fail('SUPERVISOR_SCOPE');const r=await fetch('http://supervisor'+path,{method,headers:{authorization:'Bearer '+process.env.SUPERVISOR_TOKEN,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(600000)});if(!r.ok)fail('SUPERVISOR_REQUEST_FAILED');const out=await r.json();if(out.result!=='ok')fail('SUPERVISOR_REQUEST_REJECTED');return out.data}});
