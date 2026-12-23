import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {ask,quotaSnapshot} from '../src/codex.mjs';
import {finalAnswer} from '../src/agents.mjs';
import {pollOnce,report} from '../src/device.mjs';
import {failure} from '../src/failures.mjs';

test('Codex structured quota failure before turn/start response, no provider output leaks',async()=>{
  const events=new EventEmitter();
  const request=async()=>{
    events.emit('notification',{method:'turn/completed',params:{threadId:'thread',turn:{
      id:'turn',status:'failed',error:{codexErrorInfo:'usageLimitExceeded',message:'private path'}}}});
    return {turn:{id:'turn'}};
  };
  await assert.rejects(ask({events,request},'thread','test'),error=>error.code==='quota_exceeded'&&!error.message.includes('private'));
  assert.deepEqual(quotaSnapshot({rateLimits:{primary:{usedPercent:100,resetsAt:500},secondary:{usedPercent:95,resetsAt:450}}},100),{used:100,resetAt:500});
});
test('recognizes adapter failures without mistaking successful answers for errors',()=>{
  for(const [kind,event,code] of [
    ['muse',{payload:{kind:'run_terminal',error:'permission denied'}},'permission_denied'],
    ['claude',{type:'result',is_error:true,result:'authentication_error'},'auth_required'],
    ['antigravity',{event:'result',result:{status:'ERROR',error:'rate_limit_exceeded'}},'rate_limited'],
    ['opencode',{type:'error',error:{message:'timed out'}},'timeout']
  ])assert.throws(()=>finalAnswer(kind,JSON.stringify(event)),{code});
  assert.equal(finalAnswer('claude',JSON.stringify({type:'result',subtype:'success',result:'rate_limit_exceeded'})),'rate_limit_exceeded');
});
test('quota on Codex does not stop the next request to Muse',async()=>{
  const profiles=['codex','muse'].map(kind=>({kind,mode:'native',confirm:false,bin:'/private',cwd:'/secret'}));
  const state={connectionId:'c',token:'secret',profiles:[{ref:'a'},{ref:'b'}]};
  const results=[];
  const send=async(_,action,data)=>{
    if(action==='poll')return {job:{id:'turn'+results.length,connectionId:'c',threadRef:state.profiles[results.length].ref,text:'test'}};
    results.push(data);
  };
  const answer=p=>{
    if(p.kind==='codex')throw failure('quota_exceeded');
    return 'OK';
  };
  for(let i=0;i<2;i++)await pollOnce({state,profiles},null,answer,send);
  assert.equal(results[0].errorCode,'quota_exceeded');
  assert.equal(results[1].text,'OK');
  assert.doesNotMatch(JSON.stringify(report(state,profiles)),/private|secret/);
});
test('a missing binary cannot execute and does not prevent sync of other profiles',async()=>{
  const {execFileSync}=await import('node:child_process');
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const home=await mkdtemp(join(tmpdir(),'whisper-unavailable-'));
  try{
    execFileSync(process.execPath,['--input-type=module','-e',`
      import assert from 'node:assert/strict';
      import {login,sync,pollOnce} from './src/device.mjs';
      const config={server:'https://test.invalid',device:'test',profiles:[{kind:'claude',name:'missing',bin:'/missing/whisper-test-bin',cwd:'/',enabled:true,confirm:false,session:'temporary',mode:'no-tools'}]};
      await login(config,'example',async()=>({token:'test',kind:'device',connectionId:'c'}));
      const session=await sync(config,async(_,action,data)=>assert.equal(data.details[0].issue,'agent_unavailable'));
      let called=false, result;
      await pollOnce(session,null,()=>{called=true;return 'bad'},async(_,action,data)=>{
        if(action==='poll')return {job:{id:'id',connectionId:'c',threadRef:session.state.profiles[0].ref,text:'hi'}};
        result=data;
      });
      assert.equal(called,false);
      assert.equal(result.errorCode,'agent_unavailable');
    `],{env:{...process.env,HOME:home,USERPROFILE:home}});
  }finally{await rm(home,{recursive:true,force:true})}
});
