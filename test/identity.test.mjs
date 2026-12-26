import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pkg from '../package.json' with {type:'json'};
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {destinations} from '../src/device.mjs';
import {initial,validate} from '../src/config.mjs';

test('rename and policy revisions retain bindings, new project cannot resume',()=>{
  const [p]=validate(initial()).profiles;
  const [a]=destinations([p],[]);
  a.protectedChats={chat:'native'};
  const [b]=destinations([{...p,name:'Проверка кода'}],[a]);
  assert.deepEqual(b,a);
  for(const change of [{mode:'sandbox'},{bin:'/custom'},{confirm:true},{model:'other'}]){
    const [c]=destinations([{...p,...change}],[a]);
    assert.equal(c.ref,a.ref);
    assert.deepEqual(c.protectedChats,a.protectedChats);
    assert.notEqual(c.revision,a.revision);
  }
  const [effort]=destinations([{...p,reasoningEffort:'high'}],[a]);
  assert.notEqual(effort.revision,a.revision);
  assert.equal(destinations([{...p,cwd:'/another'}],[a])[0].protectedChats,undefined);
  assert.throws(()=>destinations([{...p,kind:'claude'}],[a]));
  const dup=initial();
  dup.agents[1].id=dup.agents[0].id;
  assert.throws(()=>validate(dup),/duplicate/);
});

test('migrate a paired v2 profile once, rename, disable, enable, remove and re-add',t=>{
  const home=mkdtempSync(join(tmpdir(),'whisper-identity-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const env={...process.env,HOME:home,USERPROFILE:home};
  const run=(...args)=>execFileSync(process.execPath,args,{env,encoding:'utf8'});
  const cli=(...args)=>JSON.parse(run('bin/whisper-connector.mjs',...args,'--json'));
  const {configPath}=cli('init');
  const data={...initial(),version:2,agents:{review:{kind:'claude',enabled:true,cwd:home,bin:'/missing/test-cli'}}};
  writeFileSync(configPath,JSON.stringify(data));
  const id=randomUUID();
  run('--input-type=module','-e',`
    import {loadConfig,savePrivate} from './src/config.mjs';
    import {destinations} from './src/device.mjs';
    const config=loadConfig(),[p]=destinations(config.profiles,[]);
    p.ref='claude.review.${id}.persistent';p.protectedChats={id:'local'};
    savePrivate({secure:{owner:'0123456789abcdef',machine:{sign:{pub:'mock'},box:'mock'},senders:[{id:'mock',pub:'mock'}],heads:{}},server:config.server,token:'fake',connectionId:'test',profiles:[p]});
  `);
  const before=readdirSync(dirname(configPath));
  const preview=cli('config','migrate','--dry-run').migration;
  assert.deepEqual(preview.kept,['review']);
  assert.equal(preview.applied,false);
  assert.equal(preview.unmatched,0);
  assert.equal(preview.fromFormat,'object');
  assert.equal(preview.toFormat,'array');
  assert.deepEqual(readdirSync(dirname(configPath)),before);
  assert.equal(readFileSync(configPath,'utf8'),JSON.stringify(data));
  assert.equal(cli('edit','review','--name','Мой агент').migration.applied,true);
  assert.equal(cli('config','migrate').migration.needed,false);
  assert.equal(JSON.parse(readFileSync(configPath)).agents[0].name,'Мой агент');
  assert.equal(cli('config').settings.agents[0].id,id);
  const sync=()=>JSON.parse(run('--input-type=module','-e',`
    import {loadConfig} from './src/config.mjs';
    import {sync} from './src/device.mjs';
    const {state}=await sync(loadConfig(),async(s,path,body)=>{if(path!=='sync-v3'||!body.generation||!body.protected)throw Error();return {protected:1}});
    console.log(JSON.stringify(state.profiles.map(p=>p.protectedChats?.id)));
  `));
  assert.deepEqual(sync(),['local']);
  cli('edit','Мой агент','--enabled','false');
  assert.deepEqual(sync(),[]);
  cli('edit','Мой агент','--enabled','true');
  assert.deepEqual(sync(),['local']);
  cli('remove','Мой агент','--yes');
  cli('add','claude','--name','Мой агент','--cwd',home);
  assert.notEqual(cli('config').settings.agents[0].id,id);
  assert.equal(cli('list')[0].name,'Мой агент');
  const backups=readdirSync(dirname(configPath)).filter(s=>s.endsWith('.bak'));
  assert.equal(backups.length,1);
  assert.deepEqual(JSON.parse(readFileSync(join(dirname(configPath),backups[0]))),data);
});

test('startup reports migration and compares versions only after successful sync',t=>{
  const home=mkdtempSync(join(tmpdir(),'whisper-start-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const env={...process.env,HOME:home,USERPROFILE:home};
  const run=(...args)=>spawnSync(process.execPath,args,{env,encoding:'utf8',timeout:5000});
  const cli='bin/whisper-connector.mjs';
  const {configPath}=JSON.parse(run(cli,'init','--json').stdout);
  writeFileSync(configPath,JSON.stringify({...initial(),version:2,agents:{
    review:{kind:'claude',enabled:true,cwd:home,bin:join(home,'missing')}
  }}));
  const setup=run('--input-type=module','-e',`
    import {loadConfig,savePrivate} from './src/config.mjs';
    savePrivate({secure:{owner:'0123456789abcdef',machine:{sign:{pub:'mock'},box:'mock'},senders:[{id:'mock',pub:'mock'}],heads:{}},server:loadConfig().server,token:'secret-for-test',connectionId:'test',profiles:[],lastStartedVersion:'0.0.1'});
  `);
  assert.equal(setup.status,0);
  assert.equal(run(cli,'config','migrate','--dryrun').status,1);
  const preview=run(cli,'config','migrate','--dry-run');
  assert.match(preview.stdout,/No changes made/);
  assert.equal(JSON.parse(readFileSync(configPath)).version,2);
  const start=ok=>run('--input-type=module','-e',`
    globalThis.fetch=async url=>{
      if(url.endsWith('/poll'))process.exit(0);
      if(!url.endsWith('/sync-v3'))throw Error();
      return {ok:${ok},status:403,json:async()=>({ok:true,protected:1})};
    };
    process.argv=['node','cli','start'];
    await import('./bin/whisper-connector.mjs');
  `);
  const failed=start(false);
  assert.equal(failed.status,1);
  assert.ok(failed.stdout.includes('Whisper Connector v'+pkg.version));
  assert.match(failed.stdout,/Config v2 → v3 · migration complete/);
  assert.match(failed.stdout,/Backup:/);
  assert.doesNotMatch(failed.stdout,/Version changed|Connected/);
  const success=start(true);
  assert.equal(success.status,0,success.stderr);
  assert.ok(success.stdout.includes('Version changed: v0.0.1 → v'+pkg.version));
  assert.match(success.stdout,/Connected/);
  assert.doesNotMatch(success.stdout+success.stderr,/secret-for-test|migration complete/);
  const repeat=start(true);
  assert.equal(repeat.status,0);
  assert.doesNotMatch(repeat.stdout,/Version changed|migration complete/);
  writeFileSync(configPath,JSON.stringify({...initial(),version:2,agents:{}}));
  const explicit=JSON.parse(run(cli,'config','migrate','--json').stdout).migration;
  assert.equal(explicit.applied,true);
  assert.equal(explicit.unmatched,1);
  assert.equal(JSON.parse(readFileSync(configPath)).version,3);
});

test('Alpha 9 keyed v3 migrates once without changing device routes or chat bindings',t=>{
  const home=mkdtempSync(join(tmpdir(),'whisper-array-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const env={...process.env,HOME:home,USERPROFILE:home};
  const run=(...args)=>execFileSync(process.execPath,args,{env,encoding:'utf8'});
  const cli=(...args)=>JSON.parse(run('bin/whisper-connector.mjs',...args,'--json'));
  const {configPath}=cli('init');
  const data={...initial(),agents:{
    'Проект A':{id:randomUUID(),kind:'codex',enabled:true,mode:'sandbox',bin:join(home,'missing'),cwd:'~/A'},
    claude:{id:randomUUID(),enabled:false,confirm:true}
  }};
  writeFileSync(configPath,JSON.stringify(data));
  const before=cli('config','migrate','--dry-run').migration;
  assert.equal(before.from,3);
  assert.equal(before.needed,true);
  assert.deepEqual(before.kept,['Проект A','claude']);
  assert.deepEqual(before.added,[]);
  assert.deepEqual(JSON.parse(readFileSync(configPath)),data);
  run('--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import {loadConfig,savePrivate} from './src/config.mjs';
    import {sync,destinations} from './src/device.mjs';
    import {migrateConfig} from './src/identity.mjs';
    const old=loadConfig();
    const [route]=destinations([old.profiles[0]],[]);
    route.protectedChats={chat:'native'};
    savePrivate({secure:{owner:'0123456789abcdef',machine:{sign:{pub:'mock'},box:'mock'},senders:[{id:'mock',pub:'mock'}],heads:{}},server:old.server,token:'test',connectionId:'test',profiles:[route]});
    const requests=[];
    const send=async(_,endpoint,{profiles,inventory})=>{requests.push({endpoint,profiles,inventory});return {protected:1}};
    await sync(old,send);
    assert.ok(migrateConfig().report.applied);
    const current=loadConfig();
    assert.deepEqual(current,old);
    const {state}=await sync(current,send);
    assert.deepEqual(state.profiles,[route]);
    assert.equal(requests[0].endpoint,'sync-v3');
    assert.deepEqual(requests[1],requests[0]);
  `);
  const rows=JSON.parse(readFileSync(configPath)).agents;
  assert.equal(rows[0].cwd,'~/A');
  assert.equal(rows[1].kind,'claude');
  assert.equal(cli('config','migrate').migration.needed,false);
  cli('edit','Проект A','--name','Новое имя');
  cli('edit','claude','--name','Second');
  const changed=cli('config').settings.agents;
  assert.deepEqual(changed.map(p=>p.name),['Новое имя','Second']);
  assert.deepEqual(changed.map(p=>p.id),rows.map(p=>p.id));
  assert.equal(changed[1].cwd,home);
  assert.equal(readdirSync(dirname(configPath)).filter(s=>s.endsWith('.bak')).length,1);
});

test('array profiles require unique names and explicit kinds, IDs may be generated',()=>{
  const data=initial();
  const a={name:'Мой агент',kind:'codex',enabled:false};
  const check=agents=>validate({...data,agents});
  assert.equal(check([a]).profiles[0].name,a.name);
  for(const rows of [[a,{...a,kind:'claude'}],[{...a,name:''}],[{name:'codex',enabled:true}],[null],[{kind:'muse',enabled:true}]]){
    assert.throws(()=>check(rows));
  }
  assert.throws(()=>validate({...data,version:2}));
});
