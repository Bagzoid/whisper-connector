import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {wire} from '../src/secure-wire.mjs';
import {authorize,descriptor,handleProtected} from '../src/secure.mjs';

test('local sender policy, signed job binding, replay and private reply',async()=>{
  const state={server:'https://example.test',connectionId:randomUUID(),
    profiles:[{ref:'test',revision:randomUUID()}]};
  const identity=await wire.identity(), owner='abcd0123abcd0123', author=randomUUID();
  const card=pub=>'WSC1.'+wire.pack({origin:state.server,owner,id:author,pub});
  await authorize(state,card(identity.pub));
  await assert.rejects(authorize(state,card((await wire.identity()).pub)));
  const profiles=[{name:'test',mode:'read-only',confirm:false}];
  const d=descriptor(state,profiles),epoch=wire.random();
  const meta={origin:state.server,owner,author,connection:d.connection,peer:d.verify,
    ...state.profiles[0],mode:'read-only',id:randomUUID(),chat:randomUUID(),seq:1,prev:null,expires:Date.now()+600000};
  const make=async(fields={},sender=identity)=>({id:meta.id,connectionId:d.connection,author,
    packet:await wire.question({...meta,...fields},'private input',sender,d,epoch)});
  let runs=0;
  const run=job=>handleProtected(state,profiles,job,null,async()=>{runs++;return 'private output';},
    null,(s,m)=>{s.secure.heads[m.chat]=m;});
  for(const fields of [{connection:randomUUID()},{revision:randomUUID()},{seq:2},{expires:1},{mode:'native'}])
    await assert.rejects(run(await make(fields)));
  await assert.rejects(run(await make({},await wire.identity())));
  const job=await make();
  await assert.rejects(run({...job,packet:job.packet+'x'}));
  assert.equal(runs,0);
  const result=await run(job);
  await assert.rejects(run(job));
  assert.equal(runs,1);
  const command=await wire.verify('command',job.packet,identity.pub);
  const history=await wire.open('history',command.history,epoch,true);
  assert.deepEqual(await wire.readAnswer(job.packet,result,d,history.reply),{text:'private output'});
  await assert.rejects(wire.readAnswer((await make()).packet,result,d,history.reply));
  await assert.rejects(wire.readAnswer(job.packet,result+'x',d,history.reply));
  state.secure.senders=[];
  await assert.rejects(run(await make({seq:2,prev:meta.id})));
  assert.equal(runs,1);
});

test('secure setup explains where to copy the card and lists enabled agents only',async()=>{
  const {secureHelp,enabledAgents}=await import('../src/help.mjs');
  assert.match(secureHelp,/Ctrl\+C/);
  assert.match(secureHelp,/Devices → Trusted devices → Encrypted chats/);
  assert.match(secureHelp,/Authorize this installation to send/);
  assert.match(secureHelp,/Never paste a recovery key/);
  const rows=enabledAgents([{enabled:true,name:'Backend',kind:'codex',mode:'sandbox'},{enabled:false,name:'Disabled'}]);
  assert.match(rows,/Backend \(codex, sandbox\)/);
  assert.doesNotMatch(rows,/Disabled/);
  assert.match(enabledAgents([]),/No agents enabled/);
});
