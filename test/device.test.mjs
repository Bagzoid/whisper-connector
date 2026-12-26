import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { validate, binary, discover } from '../src/config.mjs';
import { destinations, pollOnce } from '../src/device.mjs';
import { openThread } from '../src/codex.mjs';

const sample = JSON.parse(readFileSync(new URL('../config.example.json',import.meta.url)));
test('strict config, explicit binary paths, disabled profiles and missing binaries', () => {
  assert.equal(validate(sample).profiles.length,6);
  assert.equal(binary(process.execPath,''),process.execPath);
  const local = a => validate({...sample, agents:{custom:{kind:'muse',enabled:true,...a}}});
  for (const bad of [{mode:'full-access'},{kind:'shell'},{bin:'../file'},{cwd:'relative'},{model:'--flag'},{args:[]}])
    assert.throws(()=>local(bad));
  assert.equal(validate({...sample,agents:[{name:'Codex high',kind:'codex',enabled:true,reasoningEffort:'high'}]}).profiles[0].reasoningEffort,'high');
  for(const kind of ['claude','muse','opencode']) {
    const model=kind==='opencode'?'deepseek/deepseek-v4-pro':'default';
    assert.equal(validate({...sample,agents:[{name:kind,kind,enabled:true,model,reasoningEffort:'high'}]}).profiles[0].reasoningEffort,'high');
  }
  assert.throws(()=>validate({...sample,agents:[{name:'OpenCode default',kind:'opencode',enabled:true,reasoningEffort:'high'}]}));
  assert.throws(()=>validate({...sample,agents:[{name:'Claude minimal',kind:'claude',enabled:true,reasoningEffort:'minimal'}]}));
  assert.throws(()=>validate({...sample,agents:[{name:'Antigravity effort',kind:'antigravity',enabled:true,reasoningEffort:'high'}]}));
  assert.throws(()=>validate({...sample,agents:[{name:'Codex typo',kind:'codex',enabled:true,reasoningEffort:'huge'}]}));
  assert.throws(()=>validate({...sample,token:'secret'}));
  assert.throws(()=>validate({...sample,server:'https://example.org/api'}));
  assert.equal(discover(local({bin:'/does-not-exist/cli'}))[0].status,'not-found');
});
test('init never overwrites config, JSON status does not leak secrets or forward them to a changed origin', t=>{
  const home=mkdtempSync(join(tmpdir(),'whisper-cli-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const cli=(command)=>JSON.parse(execFileSync(process.execPath,['bin/whisper-connector.mjs',command,'--json','--non-interactive'],
    {env:{...process.env,HOME:home,USERPROFILE:home},encoding:'utf8'}));
  const {configPath}=cli('init');
  assert.ok(configPath.startsWith(home));
  assert.throws(()=>cli('init'));
  assert.equal(cli('status').paired,false);
  assert.equal(cli('discover').length,5);
  assert.deepEqual(cli('doctor'),[]);
  const script=`import {login,loadDevice,logout} from './src/device.mjs';
  const server='https://whisper.bagzoid.com';
  await login({server,device:'Laptop'},'one-use',async()=>({token:'test-secret',connectionId:'test',kind:'device'}));
  try { loadDevice('https://other.invalid'); process.exit(1); } catch {}`;
  execFileSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,HOME:home,USERPROFILE:home}});
  const status=cli('status');
  assert.equal(status.paired,true);
  assert.ok(!JSON.stringify(status).includes('test-secret'));
  assert.ok(!readFileSync(configPath,'utf8').includes('test-secret'));
});
test('an old pairing cannot poll until a sender is authorized',async()=>{
  const profiles=validate(sample).profiles;
  const saved=destinations(profiles,[]);
  assert.equal(destinations(profiles,saved)[0].ref,saved[0].ref);
  assert.notEqual(destinations([{...profiles[0],cwd:'/new'}],saved)[0].ref,saved[0].ref);
  const state={server:'https://example.org',token:'test',connectionId:'one',profiles:saved};
  let network=false;
  await assert.rejects(pollOnce({state,profiles},assert.fail,assert.fail,()=>{network=true}),/secure/);
  assert.equal(network,false);
});
test('Codex enforces the selected model and sandbox without falling back',async()=>{
  const stub={request:async (_,params)=>{
    assert.equal(params.model,'test-model');
    assert.equal(params.sandbox,'workspace-write');
    return {thread:{id:'t'},cwd:'/work',approvalPolicy:'never',sandbox:{type:'workspaceWrite',networkAccess:false},model:'test-model'};
  }};
  assert.equal(await openThread(stub,'/work',null,{mode:'sandbox',model:'test-model'}),'t');
  await assert.rejects(openThread(stub,'/work',null,{mode:'native'}));
});

test('README profile examples are valid and each profile command names its own example', () => {
  const md = readFileSync(new URL('../README.md',import.meta.url),'utf8');
  const blocks = [...md.matchAll(/```json\n([\s\S]*?)```/g)].map(m=>JSON.parse(m[1]));
  assert.equal(validate(blocks[0]).profiles.length,2);
  assert.equal(blocks.length,6);
  for (const agents of blocks.slice(1)) {
    const [p] = validate({...sample,agents:[agents]}).profiles;
    assert.ok(md.includes('whisper-connector doctor --profile '+p.name));
  }
});
