import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initial,validate} from '../src/config.mjs';
import {answerTurn,destinations,pollOnce} from '../src/device.mjs';
import {openThread} from '../src/codex.mjs';

test('modes validate, old defaults and local route isolation',()=>{
  const config=initial();
  assert.ok(validate(config).profiles.every(p=>p.session==='persistent'));
  config.agents=Object.fromEntries(config.agents.map(({id,name,...row})=>[name,row])); // Pre-UUID profiles
  const old=validate({...config,version:1}).profiles;
  assert.ok(old.every(p=>p.session===(p.kind==='codex'?'persistent':'temporary')));
  const routes=destinations(old,[]);
  for (const [i,p] of old.entries()) {
    assert.equal(destinations([p],routes)[0].ref,routes[i].ref);
    assert.notEqual(destinations([{...p,session:p.session==='persistent'?'temporary':'persistent'}],routes)[0].ref,routes[i].ref);
  }
  config.agents.muse.session='last';
  assert.throws(()=>validate(config));
});

for(const kind of ['claude','antigravity','muse']){
  test(kind+': restart, explicit reset, failed resume and temporary turns',async()=>{
    const p={kind,session:'persistent',name:'test',cwd:'/tmp'};
    let state={profiles:destinations([p],[])}, expected, calls=0, mismatch=false;
    const execute=async (_,args)=>{
      if(args[0]==='export'){
        assert.equal(args[2],expected);
        return '';
      }
      calls++;
      const flag={claude:'--resume',antigravity:'--conversation',muse:'--session-id'}[kind];
      const supplied=args.includes(flag)?args[args.indexOf(flag)+1]:undefined;
      if(expected || kind!=='muse' || p.session==='temporary') assert.equal(supplied,expected);
      if(kind==='claude')assert.equal(args.includes('--no-session-persistence'),p.session==='temporary');
      if(kind==='muse')assert.equal(args.includes('--no-session-log'),p.session==='temporary');
      const id=mismatch?randomUUID():supplied??randomUUID();
      return JSON.stringify({
        claude:{type:'result',subtype:'success',result:'reply',session_id:id},
        antigravity:{event:'result',result:{status:'SUCCESS',response:'reply',conversation_id:id}},
        muse:{payload:{kind:'run_terminal',text:'reply',session_id:id}}
      }[kind]);
    };
    const turn=(fresh=false)=>answerTurn(state,p,state.profiles[0],'question',fresh,undefined,execute,
      data=>{state=JSON.parse(JSON.stringify(data));});
    assert.equal(await turn(),'reply');
    expected=state.profiles[0].threadId;
    assert.ok(expected);
    state.profiles=destinations([p],state.profiles);
    assert.equal(await turn(),'reply');
    mismatch=true;
    await assert.rejects(turn(),{code:'thread_lost'});
    assert.equal(state.profiles[0].threadId,expected);
    assert.equal(calls,3);
    const old=expected;
    mismatch=false;expected=undefined;
    await turn(true);
    assert.notEqual(state.profiles[0].threadId,old);
    p.session='temporary';
    state.profiles=destinations([p],state.profiles);
    await turn();await turn();
    assert.equal(state.profiles[0].threadId,undefined);
  });
}
test('thread loss reports an error without disclosing native IDs or stopping polling',async()=>{
  const p={kind:'claude',name:'notes',session:'persistent',confirm:false};
  const state={connectionId:'device',profiles:destinations([p],[])};
  let result;
  await pollOnce({state,profiles:[p]},null,async(_,route,text,fresh)=>{
    assert.equal(fresh,true);
    throw Object.assign(Error('private'),{code:'thread_lost'});
  },async(_,action,body)=>{
    if(action==='poll')return {job:{id:'q',connectionId:'device',threadRef:state.profiles[0].ref,newDialog:true,text:'Hi'}};
    result=body;
  });
  assert.deepEqual(result,{connectionId:'device',turnId:'q',status:'failed',errorCode:'thread_lost'});
});
test('Codex temporary sessions explicitly request an ephemeral thread',async()=>{
  await openThread({request:async(method,params)=>{
    assert.equal(method,'thread/start');assert.equal(params.ephemeral,true);
    return {thread:{id:'test'},cwd:'/tmp',approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:false}};
  }},'/tmp',undefined,{session:'temporary'});
});
