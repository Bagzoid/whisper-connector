import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {ask,quotaSnapshot} from '../src/codex.mjs';
import {finalAnswer} from '../src/agents.mjs';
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
