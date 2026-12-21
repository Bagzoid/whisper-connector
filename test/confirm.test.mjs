import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { initial, validate } from '../src/config.mjs';
import { destinations, pollOnce } from '../src/device.mjs';

const config = (version,flags={}) => ({...initial(),version,agents:{codex:{enabled:true,...flags}}});
test('new profiles default to automatic, existing profiles keep their manual route',()=>{
  assert.ok(validate(initial()).profiles.every(p=>!p.enabled && !p.confirm));
  const [manual] = validate(config(1)).profiles;
  const [auto] = validate(config(2)).profiles;
  assert.equal(manual.confirm,true);
  assert.equal(auto.confirm,false);
  const {confirm,session,...old} = manual;
  const saved = [{key:JSON.stringify(old),ref:'original',threadId:'thread'}];
  assert.equal(destinations([manual],saved)[0].threadId,'thread');
  assert.notEqual(destinations([auto],saved)[0].ref,'original');
  assert.equal(validate(config(1,{confirm:false})).profiles[0].confirm,false);
  for (const confirm of [null,1,'false',{}]) assert.throws(()=>validate(config(2,{confirm})));
});
test('only local settings control confirmation on a mixed device',async()=>{
  const {profiles} = validate({...initial(),agents:{
    codex:{enabled:true}, review:{kind:'codex',enabled:true,confirm:true}
  }});
  const state={connectionId:'device',profiles:destinations(profiles,[])};
  for (const [i,accept] of [[0,false],[1,false],[1,true]]) {
    let prompts=0,answers=0,result;
    await pollOnce({state,profiles},()=>{prompts++;return accept},()=>{answers++;return 'OK'},
      async (_,route,body)=>{
        if(route==='poll')return {job:{id:'q',connectionId:'device',threadRef:state.profiles[i].ref,text:'Hi',confirm:i===0}};
        result=body;
      });
    assert.equal(prompts,i);
    assert.equal(answers,i===0||accept?1:0);
    assert.equal(result.status,answers?'answered':'failed');
    if(!answers)assert.equal(result.errorCode,'declined');
  }
});
test('headless start reaches device setup only for automatic profiles',t=>{
  const home=mkdtempSync(join(tmpdir(),'whisper-headless-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const folder=join(home,'.config','whisper-connector');
  mkdirSync(folder,{recursive:true});
  for (const confirm of [true,false]){
    writeFileSync(join(folder,'config.json'),JSON.stringify(config(2,{confirm})));
    const child=spawnSync(process.execPath,['bin/whisper-connector.mjs','start','--non-interactive'],
      {env:{...process.env,HOME:home,USERPROFILE:home},encoding:'utf8',timeout:4000});
    assert.equal(child.status,1); // No pairing in this temporary home.
    if(confirm)assert.match(child.stderr,/Manual profiles require a terminal/);
    else assert.match(child.stdout,/Starting codex .*automatic/);
  }
});
