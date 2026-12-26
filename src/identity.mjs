import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {configPath,credentials,readConfig,resolveProfile,validate,uuid} from './config.mjs';

function legacyMode(data,p,index){
  const row=Array.isArray(data.agents)?data.agents[index]:data.agents[p.name];
  return row.session??(data.version===1&&p.kind!=='codex'?'temporary':'persistent');
}
export function retentionChanges(data,config){
  return config.profiles.filter((p,i)=>legacyMode(data,p,i)==='temporary').map(p=>p.name);
}
function oldRoute(profile,saved,session) {
  let resolved;
  try { resolved=resolveProfile(profile); } catch { resolved=profile; }
  const {id,confirm,...settings}=resolved;
  const key=JSON.stringify(confirm===false?{...settings,confirm}:settings);
  return saved.find(r=>{
    const mode=r.session??r.ref.split('.')[3]??(profile.kind==='codex'?'persistent':'temporary');
    return r.key===key && mode===session;
  });
}

export function replaceConfig(data,original,backup=false) {
  validate(data);
  const text=readFileSync(configPath,'utf8');
  if(JSON.stringify(JSON.parse(text))!==original) throw Error('Configuration changed. Retry.');
  const options={flag:'wx',mode:0o600,flush:true};
  const backupPath=backup?configPath+'.'+randomUUID()+'.bak':null;
  if(backupPath)writeFileSync(backupPath,text,options);
  const temp=configPath+'.'+randomUUID();
  writeFileSync(temp,JSON.stringify(data,null,2)+'\n',options);
  renameSync(temp,configPath);
  return backupPath;
}

export function migrateConfig({dryRun=false}={}) {
  const {data,config}=readConfig();
  const report={from:data.version,to:3,dryRun,needed:false,applied:false,kept:[],added:[],unmatched:0};
  const array=Array.isArray(data.agents);
  report.fromFormat=array?'array':'object';
  report.toFormat='array';
  report.retentionChanged=retentionChanges(data,config);
  if(array && data.agents.every(p=>p.id && !('session' in p))){
    report.kept=config.profiles.map(p=>p.name);
    return {data,report};
  }
  report.needed=true;
  const original=JSON.stringify(data);
  let saved=[];
  if(data.version!==3 && existsSync(credentials)){
    const state=JSON.parse(readFileSync(credentials,'utf8'));
    if(state.server!==config.server)throw Error('Wrong server');
    saved=state.profiles;
  }
  data.agents=config.profiles.map((p,index)=>{
    const source=array?data.agents[index]:data.agents[p.name];
    const old=saved.length?oldRoute(p,saved,legacyMode(data,p,index))?.ref.split('.')[2]:undefined;
    const id=p.id || (old && uuid.test(old) ? old : undefined);
    (id?report.kept:report.added).push(p.name);
    const row={id:id??randomUUID(),name:p.name,kind:p.kind,...source,confirm:p.confirm};
    delete row.session;
    return row;
  });
  data.version=3;
  const ids=new Set(validate(data).profiles.map(p=>p.id));
  report.unmatched=saved.filter(r=>!ids.has(r.ref.split('.')[2])).length;
  if(!dryRun){
    report.backup=replaceConfig(data,original,true);
    report.applied=true;
  }
  return {data,report};
}

// Keep chat bindings through renames and permission changes. A different project
// must explicitly recover context instead of resuming a native session elsewhere.
export function stableRoute(p,saved){
  const {id,kind,cwd,mode,bin,model,reasoningEffort,confirm}=p;
  const previous=saved.find(r=>r.ref.split('.')[2]===id);
  if(previous && previous.ref.split('.')[0]!==kind)
    throw Error('Invalid profile: create a new agent to change its type');
  const key=JSON.stringify({cwd,mode,bin,model,reasoningEffort,confirm});
  const old=previous && JSON.parse(previous.key);
  const same=old && old.cwd===cwd;
  // Suffixes are part of the server address, never a runtime session policy.
  const ref=previous?.ref || kind+'.p'+id+'.'+id+'.persistent';
  const route=same?{...previous}:{};
  delete route.session;
  const unchanged=previous?.revision && previous.key===key && previous.session!=='temporary';
  return {...route,key,ref:ref.split('.').length===3?ref+'.persistent':ref,
    revision:unchanged?previous.revision:randomUUID()};
}
