import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {cpSync,readFileSync,mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pkg from '../package.json' with {type:'json'};
import {validate} from '../src/config.mjs';
import {destinations} from '../src/device.mjs';

function temporary(t) {
  const dir=mkdtempSync(join(tmpdir(),'whisper-cli-check-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('help, version, settings and declared defaults agree without pairing', t=>{
  const home=temporary(t);
  if(process.platform!=='win32')assert.equal(execFileSync('./bin/whisper-connector.mjs',['--version'],{encoding:'utf8'}).trim(),'v'+pkg.version);
  assert.match(JSON.parse(execFileSync(process.execPath,['bin/whisper-connector.mjs','config','log-path','--json'],{env:{...process.env,HOME:home,USERPROFILE:home}})).logPath,/connector\.err\.log$/);
  const cli=(...args)=>spawnSync(process.execPath,['bin/whisper-connector.mjs',...args],{
    env:{...process.env,HOME:home,USERPROFILE:home},encoding:'utf8'
  });
  const result=(...args)=>{
    const child=cli(...args,'--json');
    assert.equal(child.status,0,child.stderr||child.stdout);
    return JSON.parse(child.stdout);
  };
  assert.equal(cli('--version').stdout.trim(),'v'+pkg.version);
  assert.equal(result('version').version,pkg.version);
  const banner=cli('--help').stdout;
  assert.ok(banner.includes('v'+pkg.version));
  assert.doesNotMatch(banner,/temporary|demo|Legacy|Config v1/);
  assert.match(cli('config','--help').stdout,/read-only, sandbox, full-access/);
  assert.equal(cli('demo').status,1);
  assert.equal(result('config','schema').properties.agents.oneOf[0].maxItems,32);
  const {configPath}=result('init');
  assert.equal(result('config','path').configPath,configPath);
  const data=JSON.parse(readFileSync(configPath));
  assert.equal(result('config','validate').valid,true);
  assert.deepEqual(result('config').settings,data);
  assert.deepEqual(result('config','show','--profile','claude').settings.agents.map(p=>p.name),['claude']);
  assert.equal(cli('config','--profile','unknown').status,1);
  assert.equal(cli('config','--anything').status,1);
  assert.equal(cli('start','--bad-option').status,1);
  const routes=destinations(validate(data).profiles,[]);
  for (const profile of Object.values(data.agents)) {
    assert.ok(!('session' in profile));
    profile.session='persistent';
  }
  assert.deepEqual(destinations(validate(data).profiles,routes),routes);
  data.version=1;
  data.agents=Object.fromEntries(data.agents.map(({name,...row})=>[name,row]));
  delete data.agents.claude.confirm;
  delete data.agents.claude.session;
  writeFileSync(configPath,JSON.stringify(data));
  const old=result('config','show');
  assert.ok(!('session' in old.settings.agents.claude));
  assert.ok(!('session' in old.settings.agents.muse));
  assert.ok(old.warnings.some(w=>w.includes('save chat history')&&w.includes('claude')));
  assert.equal(old.settings.agents.claude.confirm,true);
  assert.ok(old.warnings.length);
  assert.deepEqual(JSON.parse(readFileSync(configPath)),data);
  writeFileSync(configPath,'{"token":"private-value"}');
  const bad=cli('config','--json');
  assert.equal(bad.status,1);
  assert.ok(!(bad.stdout+bad.stderr).includes('private-value'));
});

test('updater checks the installation origin, fast-forwards and refuses local changes', t=>{
  const home=temporary(t),source=join(home,'remote'),local=join(home,'installed');
  const env={...process.env,HOME:home,USERPROFILE:home,GIT_CONFIG_NOSYSTEM:'1',
    GIT_AUTHOR_NAME:'Tester',GIT_COMMITTER_NAME:'Tester',GIT_AUTHOR_EMAIL:'test@example.invalid',GIT_COMMITTER_EMAIL:'test@example.invalid'};
  const git=(cwd,...args)=>execFileSync('git',args,{cwd,env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  mkdirSync(source);
  git(source,'init','-b','main');
  for(const name of ['src','bin','package.json'])cpSync(name,join(source,name),{recursive:true});
  const commit=dir=>{git(dir,'add','.');git(dir,'commit','-m','test')};
  commit(source);
  git(home,'clone',source,local);
  const run=(...args)=>spawnSync(process.execPath,[join(local,'bin/whisper-connector.mjs'),'update','--json',...args],{cwd:home,env,encoding:'utf8'});
  assert.equal(run().status,1);
  git(local,'remote','set-url','origin','https://github.com/Bagzoid/whisper-connector.git');
  // Replace only the test process's fetch transport, never contact GitHub.
  const call=(...args)=>{
    const script=`import {update} from './src/update.mjs';
      import {execFileSync} from 'node:child_process';
      const run=(cwd,a)=>execFileSync('git',a[0]==='fetch'?a.map(x=>x==='origin'?process.env.TEST_REMOTE:x):a,{cwd,encoding:'utf8',stdio:'pipe'}).trim();
      try{console.log(JSON.stringify(update(${args.includes('--check')},run)))}catch(e){console.log(JSON.stringify({error:e.message}))}`;
    return JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',script],{
      cwd:local,env:{...env,TEST_REMOTE:source},encoding:'utf8'
    }));
  };
  assert.equal(call('--check').status,'current');
  writeFileSync(join(source,'package.json'),JSON.stringify({...pkg,version:'9.0.0'}));
  commit(source);
  const head=()=>git(local,'rev-parse','HEAD');
  const old=head();
  assert.equal(call('--check').status,'available');
  assert.equal(head(),old);
  const dirty=join(local,'local-change');
  writeFileSync(dirty,'keep');
  assert.match(call().error,/Local changes/);
  assert.equal(head(),old);
  rmSync(dirty);
  assert.equal(call().status,'updated');
  assert.equal(head(),git(source,'rev-parse','HEAD'));
  assert.equal(call().status,'current');
  git(local,'switch','-c','topic');
  assert.match(call().error,/main branch/);
  git(local,'switch','main');
  writeFileSync(join(local,'local-change'),'ahead');
  commit(local);
  assert.match(call().error,/diverged/);
});
