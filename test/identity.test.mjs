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
  a.chats={chat:'native'};
  const [b]=destinations([{...p,name:'Проверка кода'}],[a]);
  assert.deepEqual(b,a);
  for(const change of [{mode:'sandbox'},{bin:'/custom'},{confirm:true},{model:'other'}]){
    const [c]=destinations([{...p,...change}],[a]);
    assert.equal(c.ref,a.ref);
    assert.deepEqual(c.chats,a.chats);
    assert.notEqual(c.revision,a.revision);
  }
  assert.equal(destinations([{...p,cwd:'/another'}],[a])[0].chats,undefined);
  assert.throws(()=>destinations([{...p,kind:'claude'}],[a]));
  const dup=initial();
  dup.agents.claude.id=dup.agents.codex.id;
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
    p.ref='claude.review.${id}.persistent';p.chats={id:'local'};
    savePrivate({server:config.server,token:'fake',connectionId:'test',profiles:[p]});
  `);
  const before=readdirSync(dirname(configPath));
  const preview=cli('config','migrate','--dry-run').migration;
  assert.deepEqual(preview.kept,['review']);
  assert.equal(preview.applied,false);
  assert.equal(preview.unmatched,0);
  assert.deepEqual(readdirSync(dirname(configPath)),before);
  assert.equal(readFileSync(configPath,'utf8'),JSON.stringify(data));
  assert.equal(cli('edit','review','--name','Мой агент').migration.applied,true);
  assert.equal(cli('config','migrate').migration.needed,false);
  assert.equal(cli('config').settings.agents['Мой агент'].id,id);
  const sync=()=>JSON.parse(run('--input-type=module','-e',`
    import {loadConfig} from './src/config.mjs';
    import {sync} from './src/device.mjs';
    const {state}=await sync(loadConfig(),async(s,path,body)=>{if(path!=='sync-v3'||!body.generation)throw Error()});
    console.log(JSON.stringify(state.profiles.map(p=>p.chats?.id)));
  `));
  assert.deepEqual(sync(),['local']);
  cli('edit','Мой агент','--enabled','false');
  assert.deepEqual(sync(),[]);
  cli('edit','Мой агент','--enabled','true');
  assert.deepEqual(sync(),['local']);
  cli('remove','Мой агент','--yes');
  cli('add','claude','--name','Мой агент','--cwd',home);
  assert.notEqual(cli('config').settings.agents['Мой агент'].id,id);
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
    savePrivate({server:loadConfig().server,token:'secret-for-test',connectionId:'test',profiles:[],lastStartedVersion:'0.0.1'});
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
      return {ok:${ok},status:403,json:async()=>({ok:true})};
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
