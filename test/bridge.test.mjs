import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {origin} from '../src/bridge.mjs';
import {wire} from '../src/secure-wire.mjs';

const home=mkdtempSync(join(tmpdir(),'whisper-encrypted-'));
process.env.HOME=process.env.USERPROFILE=home;
after(()=>rmSync(home,{recursive:true,force:true}));
const {privateDir,savePrivate}=await import('../src/config.mjs');
assert.equal(privateDir,join(home,'.config','whisper-connector','device'));
const {authorize,descriptor}=await import('../src/secure.mjs');
const {login,loadDevice,sync,pollOnce,report,destinations}=await import('../src/device.mjs');
const server='https://example.org', connectionId=randomUUID(), owner='abcd0123abcd0123';
const author=randomUUID(),identity=await wire.identity();
const profiles=['codex','muse'].map((kind,i)=>({id:randomUUID(),kind,name:kind,enabled:true,
  mode:i?'native':'read-only',confirm:!!i,bin:'/missing/whisper-cli',cwd:home}));
const config={server,device:'Laptop',profiles};
const state={server,connectionId,token:'fixture',profiles:destinations(profiles,[])};
await authorize(state,'WSC1.'+wire.pack({origin:server,owner,id:author,pub:identity.pub}));
const session={state,profiles};
async function exchange(index,confirm,answer,device=session) {
  const d=descriptor(device.state,device.profiles);
  const {ref,revision,mode}=d.profiles[index];
  const id=randomUUID(),epoch=wire.random();
  const packet=await wire.question({author,origin:server,owner,connection:connectionId,peer:d.verify,
    ref,revision,mode,chat:randomUUID(),id,prev:null,seq:1,expires:Date.now()+600000},'private input',identity,d,epoch);
  const m=await wire.verify('command',packet,identity.pub);
  const {reply}=await wire.open('history',m.history,epoch,true);
  let result;
  await pollOnce(device,confirm,answer,async(_,path,body)=>{
    assert.equal(body.protected,1);
    if(path==='poll')return {job:{connectionId,author,id,packet}};
    assert.equal(path,'result');
    assert.deepEqual(Object.keys(body).sort(),['connectionId','packet','protected','turnId']);
    result=await wire.readAnswer(packet,body.packet,d,reply);
  });
  return result;
}

test('rejects insecure origins and embedded credentials',()=>{
  for(const url of ['http://example.org','https://a@example.org','https://example.org/path'])assert.throws(()=>origin(url));
  assert.equal(origin(server+'/'),server);
});
test('pairing shares only code and label, then blocks sync until enrollment',async()=>{
  await login(config,'sample',async(_,path,data)=>{
    assert.equal(path,'pair');
    assert.deepEqual(data,{code:'sample',label:'Laptop'});
    return {kind:'device',connectionId,token:'fixture'};
  });
  assert.equal(loadDevice(server).code,undefined);
  await assert.rejects(sync(config,assert.fail),/secure/);
  for(const args of [['start','default'],['status','default']]){
    const child=spawnSync(process.execPath,['bin/whisper-connector.mjs',...args],{encoding:'utf8'});
    assert.equal(child.status,1);
    assert.match(child.stderr,/without a profile name/);
  }
});
test('sync requires explicit protection acknowledgement even on a known server',async()=>{
  savePrivate(state);
  await assert.rejects(sync(config,async(_,path,data)=>{
    assert.equal(path,'sync-v3');
    assert.equal(data.protected.verify,state.secure.machine.sign.pub);
    return {ok:true};
  }),/not acknowledged/);
});
test('no plaintext, mixed packets, wrong computer or unsigned command reaches an agent',async()=>{
  let called=false;
  const fail=()=>{called=true};
  for(const job of [{text:'plain'},{text:'plain',packet:'bad'},{connectionId:randomUUID(),packet:'bad'}]){
    await assert.rejects(pollOnce(session,fail,fail,async()=>({job:{id:randomUUID(),connectionId,...job}})));
  }
  await pollOnce(session,fail,fail,async(_,path,data)=> {
    if(path==='poll')return {job:{id:randomUUID(),author,connectionId,packet:'bad'}};
    assert.equal(data.rejected,true);
    assert.equal(data.text,undefined);
  });
  assert.equal(called,false);
});
test('local approval and encrypted decline on a mixed device',async()=>{
  let asked=0,ran=0;
  const answer=(p,r,text)=>{ran++;assert.equal(text,'private input');return p.kind};
  const confirm=()=>{asked++;return false};
  assert.deepEqual(await exchange(0,confirm,answer),{text:'codex'});
  assert.deepEqual(await exchange(1,confirm,answer),{error:'declined'});
  assert.deepEqual(await exchange(1,()=>true,answer),{text:'muse'});
  assert.equal(asked,1);
  assert.equal(ran,2);
});
test('only encrypted allowlisted errors, next agent remains available',async()=>{
  for(const code of ['thread_lost','quota_exceeded']){
    assert.deepEqual(await exchange(0,null,()=>{throw Object.assign(Error('private'),{code})}),{error:code});
  }
  assert.deepEqual(await exchange(1,()=>true,()=> 'OK'),{text:'OK'});
  assert.doesNotMatch(JSON.stringify(report(state,profiles)),/private|fixture|missing\//);
});
test('oversized replies never partially delivered',async()=>{
  assert.deepEqual(await exchange(0,null,()=> '界'.repeat(32001)),{error:'answer_too_large'});
});
test('unavailable agent cannot execute',async()=>{
  savePrivate(state);
  const device=await sync(config,async(_,path,data)=>{
    assert.equal(data.details[0].issue,'agent_unavailable');
    return {protected:1};
  });
  assert.deepEqual(await exchange(0,null,assert.fail,device),{error:'agent_unavailable'});
});
