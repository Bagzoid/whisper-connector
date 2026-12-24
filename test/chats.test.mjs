import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {answerTurn,destinations} from '../src/device.mjs';
test('chat slots survive restart, no implicit fallback and reject legacy session adoption',async()=>{
 const p={kind:'claude',session:'persistent',name:'test',cwd:'/tmp'};
 let state={profiles:destinations([p],[])},next,seen;
 const run=(chatId,mode)=>answerTurn(state,p,state.profiles[0],'test',mode==='start',undefined,async(_,args)=>{
   seen=args.includes('--resume')?args[args.indexOf('--resume')+1]:null;
   return JSON.stringify({type:'result',subtype:'success',result:'reply',session_id:next});
 },s=>{state=structuredClone(s)},{chatId,mode,protected:true});
 const a=randomUUID(),b=randomUUID(),first=next=randomUUID();
 await run(a,'start');assert.equal(seen,null);
 next=randomUUID();await run(b,'start');assert.equal(seen,null);
 await run(b,'resume');assert.equal(seen,next);
 next=first;await run(a,'resume');assert.equal(seen,first);
 await assert.rejects(run(randomUUID(),'resume'),{code:'thread_lost'});
 await assert.rejects(run(a,'restore'));await assert.rejects(run(a,'adopt'));
 await assert.rejects(run(a,'start'));
 assert.equal(state.profiles[0].protectedChats[a],first);
});
